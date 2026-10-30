const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { buildPayslipPdf } = require("../utils/payslipPdf");

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid payslip id", 400, "INVALID_ID");
  }
  return id;
};

// CREATE: generate a payslip from an existing payroll record
const createPayslip = async (req, res, next) => {
  try {
    const { payrollId } = req.body;
    if (!Number.isInteger(payrollId)) {
      throw new AppError("payrollId must be an integer", 422, "VALIDATION_ERROR");
    }

    const payroll = await prisma.payroll.findUnique({ where: { payrollId } });
    if (!payroll) throw new AppError("Payroll not found", 404, "PAYROLL_NOT_FOUND");

    // Only one payslip is allowed per payroll record
    const existing = await prisma.payslip.findUnique({ where: { payrollId } });
    if (existing) {
      throw new AppError(
        "Payslip already exists for this payroll",
        409,
        "PAYSLIP_ALREADY_EXISTS"
      );
    }

    // Example: PS-202610-0002 (year + month + employeeId)
    const payslipNumber = `PS-${payroll.payYear}${String(payroll.payMonth).padStart(2, "0")}-${String(payroll.employeeId).padStart(4, "0")}`;

    const payslip = await prisma.payslip.create({
      data: { payrollId, employeeId: payroll.employeeId, payslipNumber },
      include: { payroll: true },
    });

    res.status(201).json({
      success: true,
      message: "Payslip generated successfully",
      data: payslip,
    });
  } catch (err) {
    next(err);
  }
};

// READ all (supports page, limit and employeeId query parameters)
const getPayslips = async (req, res, next) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

    const where = {};
    if (req.query.employeeId !== undefined) {
      const employeeId = Number(req.query.employeeId);
      if (!Number.isInteger(employeeId)) {
        throw new AppError("employeeId must be an integer", 400, "INVALID_QUERY");
      }
      where.employeeId = employeeId;
    }

    const [items, total] = await Promise.all([
      prisma.payslip.findMany({
        where,
        include: { payroll: true },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { generatedAt: "desc" },
      }),
      prisma.payslip.count({ where }),
    ]);

    res.json({
      success: true,
      message: "Payslips retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

// READ one
const getPayslipById = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const payslip = await prisma.payslip.findUnique({
      where: { payslipId: id },
      include: { payroll: true },
    });
    if (!payslip) throw new AppError("Payslip not found", 404, "PAYSLIP_NOT_FOUND");

    res.json({
      success: true,
      message: "Payslip retrieved successfully",
      data: payslip,
    });
  } catch (err) {
    next(err);
  }
};

// DOWNLOAD: build the payslip PDF on demand and send it as a file
const downloadPayslip = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const payslip = await prisma.payslip.findUnique({
      where: { payslipId: id },
      include: { payroll: true },
    });
    if (!payslip) throw new AppError("Payslip not found", 404, "PAYSLIP_NOT_FOUND");

    buildPayslipPdf(payslip, res);
  } catch (err) {
    next(err);
  }
};

module.exports = { createPayslip, getPayslips, getPayslipById, downloadPayslip };
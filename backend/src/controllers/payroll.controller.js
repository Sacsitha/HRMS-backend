const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { calculatePayroll } = require("../utils/payrollCalculator");

const PAYROLL_STATUSES = ["Pending", "Paid"];


const validatePayroll = (body) => {
  const { employeeId, payMonth, payYear, bonus, otherDeductions } = body;

  if (!Number.isInteger(employeeId)) return "employeeId must be an integer";
  if (!Number.isInteger(payMonth) || payMonth < 1 || payMonth > 12) {
    return "payMonth must be an integer between 1 and 12";
  }
  if (!Number.isInteger(payYear) || payYear < 2000 || payYear > 2100) {
    return "payYear must be a valid year (2000-2100)";
  }
  if (bonus !== undefined && (typeof bonus !== "number" || bonus < 0)) {
    return "bonus must be a number, 0 or more";
  }
  if (otherDeductions !== undefined && (typeof otherDeductions !== "number" || otherDeductions < 0)) {
    return "otherDeductions must be a number, 0 or more";
  }
  return null;
};

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid payroll id", 400, "INVALID_ID");
  }
  return id;
};


const createPayroll = async (req, res, next) => {
  try {
    const message = validatePayroll(req.body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { employeeId, payMonth, payYear, bonus = 0, otherDeductions = 0 } = req.body;

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    
    const existing = await prisma.payroll.findUnique({
      where: { employeeId_payMonth_payYear: { employeeId, payMonth, payYear } },
    });
    if (existing) {
      throw new AppError(
        "Payroll already exists for this employee and month",
        409,
        "PAYROLL_ALREADY_EXISTS"
      );
    }

   
    const endOfMonth = new Date(Date.UTC(payYear, payMonth, 0, 23, 59, 59));
    const salary = await prisma.salaryDetail.findFirst({
      where: { employeeId, effectiveDate: { lte: endOfMonth } },
      orderBy: { effectiveDate: "desc" },
    });
    if (!salary) {
      throw new AppError(
        "No salary details found for this employee and month",
        404,
        "SALARY_NOT_FOUND"
      );
    }

    
    const result = calculatePayroll({
      basicSalary: salary.basicSalary,
      allowances: salary.allowances,
      bonus,
      otherDeductions: Number(salary.deductions) + otherDeductions,
    });

    const payroll = await prisma.payroll.create({
      data: { employeeId, payMonth, payYear, ...result },
    });

    res.status(201).json({
      success: true,
      message: "Payroll calculated successfully",
      data: payroll,
    });
  } catch (err) {
    next(err);
  }
};


const getPayrolls = async (req, res, next) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

    const where = {};
    for (const field of ["employeeId", "payMonth", "payYear"]) {
      if (req.query[field] !== undefined) {
        const value = Number(req.query[field]);
        if (!Number.isInteger(value)) {
          throw new AppError(`${field} must be an integer`, 400, "INVALID_QUERY");
        }
        where[field] = value;
      }
    }
    if (req.query.status !== undefined) {
      if (!PAYROLL_STATUSES.includes(req.query.status)) {
        throw new AppError("status must be Pending or Paid", 400, "INVALID_QUERY");
      }
      where.status = req.query.status;
    }

    const [items, total] = await Promise.all([
      prisma.payroll.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ payYear: "desc" }, { payMonth: "desc" }],
      }),
      prisma.payroll.count({ where }),
    ]);

    res.json({
      success: true,
      message: "Payrolls retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

const getPayrollById = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const payroll = await prisma.payroll.findUnique({ where: { payrollId: id } });
    if (!payroll) throw new AppError("Payroll not found", 404, "PAYROLL_NOT_FOUND");

    res.json({
      success: true,
      message: "Payroll retrieved successfully",
      data: payroll,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { createPayroll, getPayrolls, getPayrollById };
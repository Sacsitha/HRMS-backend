const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { calculatePayroll } = require("../utils/payrollCalculator");

const PAYROLL_STATUSES = ["Pending", "Paid"];

// Validates the request body used to create a payroll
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


const getPaging = (query) => {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
  return { page, limit };
};


const buildPayrollFilters = (query) => {
  const where = {};
  for (const field of ["employeeId", "payMonth", "payYear"]) {
    if (query[field] !== undefined) {
      const value = Number(query[field]);
      if (!Number.isInteger(value)) {
        throw new AppError(`${field} must be an integer`, 400, "INVALID_QUERY");
      }
      where[field] = value;
    }
  }
  if (query.status !== undefined) {
    if (!PAYROLL_STATUSES.includes(query.status)) {
      throw new AppError("status must be Pending or Paid", 400, "INVALID_QUERY");
    }
    where.status = query.status;
  }
  return where;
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

    // Deductions saved in SalaryDetail are treated as "other" deductions
    const result = calculatePayroll({
      basicSalary: salary.basicSalary,
      allowances: salary.allowances,
      bonus,
      otherDeductions: Number(salary.deductions) + otherDeductions,
    });

    // Save the payroll and its audit log together, so both succeed or both fail
    const payroll = await prisma.$transaction(async (tx) => {
      const created = await tx.payroll.create({
        data: { employeeId, payMonth, payYear, ...result },
      });
      await tx.payrollAuditLog.create({
        data: {
          payrollId: created.payrollId,
          action: "Created",
          newStatus: created.status,
          note: "Payroll calculated",
        },
      });
      return created;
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

// READ all (filters: employeeId, payMonth, payYear, status; paging: page, limit)
const getPayrolls = async (req, res, next) => {
  try {
    const { page, limit } = getPaging(req.query);
    const where = buildPayrollFilters(req.query);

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

// HISTORY: payroll history of one employee, newest month first, with payslip info
const getPayrollHistory = async (req, res, next) => {
  try {
    const where = buildPayrollFilters(req.query);
    if (where.employeeId === undefined) {
      throw new AppError("employeeId query parameter is required", 422, "VALIDATION_ERROR");
    }

    const employee = await prisma.employee.findUnique({
      where: { employeeId: where.employeeId },
    });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const { page, limit } = getPaging(req.query);

    const [items, total] = await Promise.all([
      prisma.payroll.findMany({
        where,
        include: { payslip: { select: { payslipId: true, payslipNumber: true } } },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ payYear: "desc" }, { payMonth: "desc" }],
      }),
      prisma.payroll.count({ where }),
    ]);

    res.json({
      success: true,
      message: "Payroll history retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

// READ one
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

// UPDATE STATUS: Pending -> Paid only. A paid payroll cannot be changed back.
const updatePayrollStatus = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const { status, note } = req.body;

    if (!PAYROLL_STATUSES.includes(status)) {
      throw new AppError("status must be Pending or Paid", 422, "VALIDATION_ERROR");
    }
    if (note !== undefined && typeof note !== "string") {
      throw new AppError("note must be a string", 422, "VALIDATION_ERROR");
    }

    const existing = await prisma.payroll.findUnique({ where: { payrollId: id } });
    if (!existing) throw new AppError("Payroll not found", 404, "PAYROLL_NOT_FOUND");

    if (existing.status === status) {
      throw new AppError(
        `Payroll is already ${status}`,
        409,
        "INVALID_STATUS_TRANSITION"
      );
    }
    if (existing.status === "Paid") {
      throw new AppError(
        "A paid payroll cannot be changed back to Pending",
        409,
        "INVALID_STATUS_TRANSITION"
      );
    }

    // Update the payroll and write the audit log together
    const updated = await prisma.$transaction(async (tx) => {
      const payroll = await tx.payroll.update({
        where: { payrollId: id },
        data: { status, paidAt: new Date() },
      });
      await tx.payrollAuditLog.create({
        data: {
          payrollId: id,
          action: "StatusChanged",
          oldStatus: existing.status,
          newStatus: status,
          note: note || null,
        },
      });
      return payroll;
    });

    res.json({
      success: true,
      message: "Payroll status updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

// AUDIT LOGS: list the recorded changes of one payroll, newest first
const getPayrollAuditLogs = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const payroll = await prisma.payroll.findUnique({ where: { payrollId: id } });
    if (!payroll) throw new AppError("Payroll not found", 404, "PAYROLL_NOT_FOUND");

    const { page, limit } = getPaging(req.query);

    const [items, total] = await Promise.all([
      prisma.payrollAuditLog.findMany({
        where: { payrollId: id },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: "desc" }, { auditId: "desc" }],
      }),
      prisma.payrollAuditLog.count({ where: { payrollId: id } }),
    ]);

    res.json({
      success: true,
      message: "Payroll audit logs retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createPayroll,
  getPayrolls,
  getPayrollHistory,
  getPayrollById,
  updatePayrollStatus,
  getPayrollAuditLogs,
};
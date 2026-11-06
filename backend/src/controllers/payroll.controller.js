const prisma = require("../config/prisma");
const {
  getApprovedPayrollPolicy,
  getPayrollPolicyFingerprint,
} = require("../config/payrollPolicy");
const AppError = require("../utils/AppError");
const {
  calculatePayroll,
  calculateProratedSalary,
  toCents,
  fromCents,
} = require("../utils/payrollCalculator");

const PAYROLL_STATUSES = ["Pending", "Paid"];
const MAX_PAGE = 1000000;

const validatePayroll = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "A payroll request object is required";
  }
  const allowedFields = new Set(["employeeId", "payMonth", "payYear", "bonus", "otherDeductions"]);
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return "Unknown payroll request field";
  }
  const { employeeId, payMonth, payYear, bonus, otherDeductions } = body;

  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return "employeeId must be a positive integer";
  }
  if (!Number.isInteger(payMonth) || payMonth < 1 || payMonth > 12) {
    return "payMonth must be an integer between 1 and 12";
  }
  if (!Number.isInteger(payYear) || payYear < 2000 || payYear > 2100) {
    return "payYear must be a valid year (2000-2100)";
  }
  for (const [field, value] of Object.entries({ bonus, otherDeductions })) {
    if (value !== undefined) {
      try {
        toCents(value, field);
      } catch {
        return `${field} must be a non-negative amount with at most two decimal places`;
      }
    }
  }
  return null;
};

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AppError("Invalid payroll id", 400, "INVALID_ID");
  }
  return id;
};

const getPaging = (query) => {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAGE ||
    !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError("page or limit is invalid", 400, "INVALID_QUERY");
  }
  return { page, limit };
};

const buildPayrollFilters = (query) => {
  const where = {};
  for (const field of ["employeeId", "payMonth", "payYear"]) {
    if (query[field] !== undefined) {
      const value = Number(query[field]);
      if (!Number.isSafeInteger(value)) {
        throw new AppError(`${field} must be an integer`, 400, "INVALID_QUERY");
      }
      if (field === "employeeId" && value <= 0 ||
        field === "payMonth" && (value < 1 || value > 12) ||
        field === "payYear" && (value < 2000 || value > 2100)) {
        throw new AppError(`${field} is outside the supported range`, 400, "INVALID_QUERY");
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

const payrollPolicy = () => {
  const policy = getApprovedPayrollPolicy();
  if (!policy) {
    throw new AppError(
      "Payroll calculations are disabled until an approved payroll policy is configured",
      503,
      "PAYROLL_POLICY_REQUIRED"
    );
  }
  try {
    calculatePayroll({ basicSalary: "0.00", policy });
    if (!policy.proration || !["calendarDays", "workingDays"].includes(policy.proration.basis)) {
      throw new RangeError("proration basis is not configured");
    }
  } catch (error) {
    throw new AppError(
      `The configured payroll policy is invalid: ${error.message}`,
      503,
      "PAYROLL_POLICY_INVALID"
    );
  }
  return policy;
};

const verifyPolicyMetadata = async (tx, payrollId, policy) => {
  const created = await tx.payrollAuditLog.findFirst({
    where: { payrollId, action: "Created" },
    orderBy: [{ createdAt: "asc" }, { auditId: "asc" }],
  });
  if (!created) return false;
  try {
    const metadata = JSON.parse(created.note);
    return metadata.type === "PayrollCalculation" &&
      metadata.policy?.id === policy.policyId &&
      metadata.policy?.version === policy.version &&
      metadata.policy?.fingerprint === getPayrollPolicyFingerprint(policy);
  } catch {
    return false;
  }
};

const mapDatabaseError = (err, next, uniqueMessage, uniqueCode) => {
  if (err.code === "P2002") {
    return next(new AppError(uniqueMessage, 409, uniqueCode));
  }
  if (err.code === "P2034") {
    return next(new AppError(
      "A concurrent payroll change conflicted with this operation; retry the request",
      409,
      "CONCURRENT_PAYROLL_CHANGE"
    ));
  }
  if (err.code === "P2003") {
    return next(new AppError("The referenced employee or payroll record does not exist", 404, "RELATED_RECORD_NOT_FOUND"));
  }
  return next(err);
};

const createPayroll = async (req, res, next) => {
  try {
    const message = validatePayroll(req.body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");
    const policy = payrollPolicy();
    const { employeeId, payMonth, payYear, bonus = 0, otherDeductions = 0 } = req.body;

    const payroll = await prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({ where: { employeeId } });
      if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

      const monthEnd = new Date(Date.UTC(payYear, payMonth, 0, 23, 59, 59, 999));
      const salaryRecords = await tx.salaryDetail.findMany({
        where: { employeeId, effectiveDate: { lte: monthEnd } },
        orderBy: { effectiveDate: "asc" },
      });
      if (salaryRecords.length === 0) {
        throw new AppError(
          "No salary details found for this employee and month",
          404,
          "SALARY_NOT_FOUND"
        );
      }

      let prorated;
      let calculated;
      try {
        prorated = calculateProratedSalary({
          salaryRecords: salaryRecords.map((record) => ({
            salaryId: record.salaryId,
            basicSalary: record.basicSalary,
            allowances: record.allowances,
            deductions: record.deductions,
            effectiveDate: record.effectiveDate.toISOString().slice(0, 10),
          })),
          year: payYear,
          month: payMonth,
          proration: policy.proration,
        });
        const combinedDeductions = fromCents(
          toCents(prorated.otherDeductions, "salary deductions") +
          toCents(otherDeductions, "otherDeductions")
        );
        calculated = calculatePayroll({
          basicSalary: prorated.basicSalary,
          allowances: prorated.allowances,
          bonus,
          otherDeductions: combinedDeductions,
          policy,
        });
      } catch (error) {
        throw new AppError(
          `Payroll inputs or policy are invalid: ${error.message}`,
          422,
          "PAYROLL_CALCULATION_INVALID"
        );
      }

      if (calculated.etf !== "0.00" || calculated.employerContributions !== "0.00") {
        throw new AppError(
          "The current payroll schema cannot persist ETF or employer contribution breakdowns",
          503,
          "PAYROLL_SCHEMA_INCOMPATIBLE"
        );
      }
      const { etf, employerContributions, ...persistedCalculation } = calculated;
      const metadata = JSON.stringify({
        type: "PayrollCalculation",
        policy: {
          id: policy.policyId,
          version: policy.version,
          fingerprint: getPayrollPolicyFingerprint(policy),
          approvedBy: policy.approvedBy,
          approvedAt: policy.approvedAt,
        },
        proration: {
          basis: policy.proration.basis,
          payableDays: prorated.payableDays,
          segments: prorated.segments,
        },
      });
      const created = await tx.payroll.create({
        data: { employeeId, payMonth, payYear, ...persistedCalculation },
      });
      await tx.payrollAuditLog.create({
        data: {
          payrollId: created.payrollId,
          action: "Created",
          newStatus: created.status,
          note: metadata,
          performedBy: req.user.employeeId,
        },
      });
      return created;
    }, { isolationLevel: "Serializable" });

    return res.status(201).json({
      success: true,
      message: "Payroll calculated successfully",
      data: payroll,
    });
  } catch (err) {
    return mapDatabaseError(err, next, "Payroll already exists for this employee and month", "PAYROLL_ALREADY_EXISTS");
  }
};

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
    return res.json({
      success: true,
      message: "Payrolls retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    return next(err);
  }
};

const getPayrollHistory = async (req, res, next) => {
  try {
    const where = buildPayrollFilters(req.query);
    if (where.employeeId === undefined) {
      throw new AppError("employeeId query parameter is required", 422, "VALIDATION_ERROR");
    }
    const employee = await prisma.employee.findUnique({ where: { employeeId: where.employeeId } });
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
    return res.json({
      success: true,
      message: "Payroll history retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    return next(err);
  }
};

const getPayrollById = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const payroll = await prisma.payroll.findUnique({ where: { payrollId: id } });
    if (!payroll) throw new AppError("Payroll not found", 404, "PAYROLL_NOT_FOUND");
    return res.json({
      success: true,
      message: "Payroll retrieved successfully",
      data: payroll,
    });
  } catch (err) {
    return next(err);
  }
};

const updatePayrollStatus = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!req.body || Object.keys(req.body).some((key) => !["status", "note"].includes(key))) {
      throw new AppError("Unknown payroll status field", 422, "VALIDATION_ERROR");
    }
    const { status, note } = req.body;
    if (!PAYROLL_STATUSES.includes(status)) {
      throw new AppError("status must be Pending or Paid", 422, "VALIDATION_ERROR");
    }
    if (note !== undefined && (typeof note !== "string" || note.length > 1000)) {
      throw new AppError("note must be a string no longer than 1000 characters", 422, "VALIDATION_ERROR");
    }
    const policy = payrollPolicy();

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.payroll.findUnique({ where: { payrollId: id } });
      if (!existing) throw new AppError("Payroll not found", 404, "PAYROLL_NOT_FOUND");
      if (existing.status === status || existing.status === "Paid") {
        throw new AppError(
          existing.status === status
            ? `Payroll is already ${status}`
            : "A paid payroll cannot be changed back to Pending",
          409,
          "INVALID_STATUS_TRANSITION"
        );
      }
      if (status !== "Paid" || !await verifyPolicyMetadata(tx, id, policy)) {
        throw new AppError(
          "Only payroll calculated under the currently approved policy can be finalized",
          409,
          "PAYROLL_POLICY_MISMATCH"
        );
      }

      const result = await tx.payroll.updateMany({
        where: { payrollId: id, status: "Pending" },
        data: { status: "Paid", paidAt: new Date() },
      });
      if (result.count !== 1) {
        throw new AppError(
          "Payroll status changed concurrently; reload and retry",
          409,
          "INVALID_STATUS_TRANSITION"
        );
      }
      const payroll = await tx.payroll.findUnique({ where: { payrollId: id } });
      await tx.payrollAuditLog.create({
        data: {
          payrollId: id,
          action: "StatusChanged",
          oldStatus: existing.status,
          newStatus: "Paid",
          note: note || null,
          performedBy: req.user.employeeId,
        },
      });
      return payroll;
    }, { isolationLevel: "Serializable" });
    return res.json({
      success: true,
      message: "Payroll status updated successfully",
      data: updated,
    });
  } catch (err) {
    return mapDatabaseError(err, next, "Payroll status changed concurrently", "INVALID_STATUS_TRANSITION");
  }
};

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
    return res.json({
      success: true,
      message: "Payroll audit logs retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    return next(err);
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

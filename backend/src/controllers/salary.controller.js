const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { toCents } = require("../utils/payrollCalculator");

const SALARY_FIELDS = new Set([
  "employeeId",
  "basicSalary",
  "allowances",
  "deductions",
  "effectiveDate",
]);

const parseEffectiveDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? null
    : date;
};

const validateSalary = (body, isUpdate = false) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "A salary details object is required";
  }
  if (Object.keys(body).some((field) => !SALARY_FIELDS.has(field))) {
    return "Unknown salary details field";
  }
  if (isUpdate && Object.hasOwn(body, "employeeId")) {
    return "employeeId cannot be changed";
  }
  if (isUpdate && Object.keys(body).length === 0) {
    return "At least one salary field is required";
  }
  const { employeeId, basicSalary, allowances, deductions, effectiveDate } = body;

  if (!isUpdate) {
    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return "employeeId must be a positive integer";
    }
    if (basicSalary === undefined) return "basicSalary is required";
    if (!effectiveDate) return "effectiveDate is required";
  }

  for (const [field, value] of Object.entries({ basicSalary, allowances, deductions })) {
    if (value !== undefined) {
      try {
        toCents(value, field);
      } catch {
        return `${field} must be a non-negative amount with at most two decimal places`;
      }
    }
  }
  if (effectiveDate !== undefined && !parseEffectiveDate(effectiveDate)) {
    return "effectiveDate must be a real date in YYYY-MM-DD format";
  }
  return null;
};

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AppError("Invalid salary id", 400, "INVALID_ID");
  }
  return id;
};

const createSalary = async (req, res, next) => {
  try {
    const message = validateSalary(req.body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");
    throw new AppError(
      "Salary changes are unavailable until durable salary audit logging is available",
      503,
      "SALARY_AUDIT_UNAVAILABLE"
    );
  } catch (err) {
    return next(err);
  }
};

const getSalaries = async (req, res, next) => {
  try {
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    const limit = req.query.limit === undefined ? 20 : Number(req.query.limit);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new AppError("page or limit is invalid", 400, "INVALID_QUERY");
    }

    const where = {};
    if (req.query.employeeId !== undefined) {
      const employeeId = Number(req.query.employeeId);
      if (!Number.isSafeInteger(employeeId) || employeeId <= 0) {
        throw new AppError("employeeId must be a positive integer", 400, "INVALID_QUERY");
      }
      where.employeeId = employeeId;
    }

    const [items, total] = await Promise.all([
      prisma.salaryDetail.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { effectiveDate: "desc" },
      }),
      prisma.salaryDetail.count({ where }),
    ]);

    return res.json({
      success: true,
      message: "Salary details retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    return next(err);
  }
};

const getSalaryById = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const salary = await prisma.salaryDetail.findUnique({ where: { salaryId: id } });
    if (!salary) throw new AppError("Salary details not found", 404, "SALARY_NOT_FOUND");
    return res.json({
      success: true,
      message: "Salary details retrieved successfully",
      data: salary,
    });
  } catch (err) {
    return next(err);
  }
};

const updateSalary = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const message = validateSalary(req.body, true);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");
    const existing = await prisma.salaryDetail.findUnique({ where: { salaryId: id } });
    if (!existing) throw new AppError("Salary details not found", 404, "SALARY_NOT_FOUND");
    throw new AppError(
      "Salary corrections are unavailable until durable salary audit logging is available",
      503,
      "SALARY_AUDIT_UNAVAILABLE"
    );
  } catch (err) {
    return next(err);
  }
};

const deleteSalary = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const existing = await prisma.salaryDetail.findUnique({ where: { salaryId: id } });
    if (!existing) throw new AppError("Salary details not found", 404, "SALARY_NOT_FOUND");
    throw new AppError(
      "Salary records are immutable and cannot be deleted",
      409,
      "SALARY_HISTORY_IMMUTABLE"
    );
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  createSalary,
  getSalaries,
  getSalaryById,
  updateSalary,
  deleteSalary,
};

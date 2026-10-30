const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");

// தவறான data-ஐ தடுக்கும் function
const validateSalary = (body, isUpdate = false) => {
  const { employeeId, basicSalary, allowances, deductions, effectiveDate } = body;

  if (!isUpdate) {
    if (!Number.isInteger(employeeId)) return "employeeId must be an integer";
    if (basicSalary === undefined) return "basicSalary is required";
    if (!effectiveDate) return "effectiveDate is required";
  }

  if (basicSalary !== undefined && (typeof basicSalary !== "number" || basicSalary < 0)) {
    return "basicSalary must be a number, 0 or more";
  }
  if (allowances !== undefined && (typeof allowances !== "number" || allowances < 0)) {
    return "allowances must be a number, 0 or more";
  }
  if (deductions !== undefined && (typeof deductions !== "number" || deductions < 0)) {
    return "deductions must be a number, 0 or more";
  }
  if (effectiveDate !== undefined && Number.isNaN(new Date(effectiveDate).getTime())) {
    return "effectiveDate must be a valid date (YYYY-MM-DD)";
  }
  return null;
};

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid salary id", 400, "INVALID_ID");
  }
  return id;
};

// CREATE
const createSalary = async (req, res, next) => {
  try {
    const message = validateSalary(req.body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { employeeId, basicSalary, allowances = 0, deductions = 0, effectiveDate } = req.body;

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const salary = await prisma.salaryDetail.create({
      data: {
        employeeId,
        basicSalary,
        allowances,
        deductions,
        effectiveDate: new Date(effectiveDate),
      },
    });

    res.status(201).json({
      success: true,
      message: "Salary details created successfully",
      data: salary,
    });
  } catch (err) {
    next(err);
  }
};

// READ all (page, limit, employeeId query parameters)
const getSalaries = async (req, res, next) => {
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
      prisma.salaryDetail.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { effectiveDate: "desc" },
      }),
      prisma.salaryDetail.count({ where }),
    ]);

    res.json({
      success: true,
      message: "Salary details retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

// READ one
const getSalaryById = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const salary = await prisma.salaryDetail.findUnique({ where: { salaryId: id } });
    if (!salary) throw new AppError("Salary details not found", 404, "SALARY_NOT_FOUND");

    res.json({
      success: true,
      message: "Salary details retrieved successfully",
      data: salary,
    });
  } catch (err) {
    next(err);
  }
};

// UPDATE (PATCH - மாற்ற வேண்டிய fields மட்டும் அனுப்பலாம்)
const updateSalary = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);

    const message = validateSalary(req.body, true);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const existing = await prisma.salaryDetail.findUnique({ where: { salaryId: id } });
    if (!existing) throw new AppError("Salary details not found", 404, "SALARY_NOT_FOUND");

    const { basicSalary, allowances, deductions, effectiveDate } = req.body;

    const updated = await prisma.salaryDetail.update({
      where: { salaryId: id },
      data: {
        basicSalary,
        allowances,
        deductions,
        effectiveDate: effectiveDate ? new Date(effectiveDate) : undefined,
      },
    });

    res.json({
      success: true,
      message: "Salary details updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE
const deleteSalary = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);

    const existing = await prisma.salaryDetail.findUnique({ where: { salaryId: id } });
    if (!existing) throw new AppError("Salary details not found", 404, "SALARY_NOT_FOUND");

    await prisma.salaryDetail.delete({ where: { salaryId: id } });

    res.json({
      success: true,
      message: "Salary details deleted successfully",
      data: null,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createSalary,
  getSalaries,
  getSalaryById,
  updateSalary,
  deleteSalary,
};
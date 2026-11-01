const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid evaluation id", 400, "INVALID_ID");
  }
  return id;
};

// Validates the request body for create
const validateEvaluation = (body) => {
  const { employeeId, periodLabel } = body;
  if (!Number.isInteger(employeeId)) return "employeeId must be an integer";
  if (typeof periodLabel !== "string" || periodLabel.trim() === "" || periodLabel.length > 50) {
    return "periodLabel must be a non-empty string of at most 50 characters (for example 2026-Q4)";
  }
  return null;
};

// CREATE: start an evaluation for an employee and a period. Ratings are added in the next step.
const createEvaluation = async (req, res, next) => {
  try {
    const message = validateEvaluation(req.body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { employeeId } = req.body;
    const periodLabel = req.body.periodLabel.trim();

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const existing = await prisma.performanceEvaluation.findUnique({
      where: { employeeId_periodLabel: { employeeId, periodLabel } },
    });
    if (existing) {
      throw new AppError(
        "An evaluation already exists for this employee and period",
        409,
        "EVALUATION_ALREADY_EXISTS"
      );
    }

    // Ratings start at 0, which means "not rated yet". Real ratings are 1 to 5.
    const evaluation = await prisma.performanceEvaluation.create({
      data: {
        employeeId,
        periodLabel,
        workQuality: 0,
        productivity: 0,
        teamwork: 0,
        communication: 0,
        overallRating: 0,
      },
    });

    res.status(201).json({
      success: true,
      message: "Performance evaluation created successfully",
      data: evaluation,
    });
  } catch (err) {
    next(err);
  }
};

// READ all (filters: employeeId, periodLabel, status; paging: page, limit)
const getEvaluations = async (req, res, next) => {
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
    if (req.query.periodLabel !== undefined) {
      where.periodLabel = String(req.query.periodLabel);
    }
    if (req.query.status !== undefined) {
      if (!["Draft", "Submitted"].includes(req.query.status)) {
        throw new AppError("status must be Draft or Submitted", 400, "INVALID_QUERY");
      }
      where.status = req.query.status;
    }

    const [items, total] = await Promise.all([
      prisma.performanceEvaluation.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
      }),
      prisma.performanceEvaluation.count({ where }),
    ]);

    res.json({
      success: true,
      message: "Performance evaluations retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

// READ one
const getEvaluationById = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const evaluation = await prisma.performanceEvaluation.findUnique({
      where: { evaluationId: id },
    });
    if (!evaluation) {
      throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
    }

    res.json({
      success: true,
      message: "Performance evaluation retrieved successfully",
      data: evaluation,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { createEvaluation, getEvaluations, getEvaluationById };
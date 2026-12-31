const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
  assertEmployeeAccess,
  assertNotSelfReview,
  requireEmployeeActor,
} = require("../middleware/performanceAuthorization");
const {
  assertAllowedFields,
  isPositiveDatabaseInteger,
  parsePositiveInteger,
  getPagination,
} = require("../utils/requestValidation");

const hideEvaluatorNotes = (req, evaluation) => {
  if (req.performancePrincipal.permissions.includes("performance:evaluations:notes:read")) {
    return evaluation;
  }
  if (Array.isArray(evaluation)) {
    return evaluation.map((item) => hideEvaluatorNotes(req, item));
  }
  const visible = { ...evaluation };
  delete visible.strengths;
  delete visible.improvementAreas;
  return visible;
};

// Validates the request body for create
const validateEvaluation = (body) => {
  assertAllowedFields(body, ["employeeId", "periodLabel"], "Evaluation");
  const { employeeId, periodLabel } = body;
  if (!isPositiveDatabaseInteger(employeeId)) return "employeeId must be a positive integer";
  if (
    typeof periodLabel !== "string" ||
    periodLabel.trim() === "" ||
    periodLabel.trim().length > 50
  ) {
    return "periodLabel must be a non-empty string of at most 50 characters (for example 2026-Q4)";
  }
  return null;
};

// CREATE: start an evaluation for an employee and a period. Ratings are added in the next step.
const createEvaluation = async (req, res, next) => {
  try {
    const body = req.body || {};
    const message = validateEvaluation(body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { employeeId } = body;
    assertEmployeeAccess(req, employeeId, "performance:evaluations:write", true);
    assertNotSelfReview(req, employeeId);
    const actorEmployeeId = await requireEmployeeActor(req, prisma);
    const periodLabel = body.periodLabel.trim();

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
        evaluatedBy: actorEmployeeId,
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
    const { page, limit } = getPagination(req.query);

    if (req.query.employeeId === undefined) {
      throw new AppError("employeeId is required", 400, "INVALID_QUERY");
    }
    const employeeId = parsePositiveInteger(req.query.employeeId, "employeeId");
    assertEmployeeAccess(req, employeeId, "performance:evaluations:read");
    const employee = await prisma.employee.findUnique({ where: { employeeId }, select: { employeeId: true } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");
    const where = { employeeId };
    if (req.query.periodLabel !== undefined) {
      if (
        typeof req.query.periodLabel !== "string" ||
        req.query.periodLabel.trim().length === 0 ||
        req.query.periodLabel.length > 50
      ) {
        throw new AppError("periodLabel must be a non-empty string of at most 50 characters", 400, "INVALID_QUERY");
      }
      where.periodLabel = req.query.periodLabel.trim();
    }
    if (req.query.status !== undefined) {
      if (!["Draft", "Submitted"].includes(req.query.status)) {
        throw new AppError("status must be Draft or Submitted", 400, "INVALID_QUERY");
      }
      if (
        req.query.status === "Draft" &&
        !req.performancePrincipal.permissions.includes("performance:evaluations:drafts:read")
      ) {
        throw new AppError("Insufficient permission", 403, "FORBIDDEN");
      }
      where.status = req.query.status;
    } else {
      where.status = "Submitted";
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
      data: { items: hideEvaluatorNotes(req, items), page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

// READ one
const getEvaluationById = async (req, res, next) => {
  try {
    const id = parsePositiveInteger(req.params.id, "evaluation id");
    const evaluation = await prisma.performanceEvaluation.findUnique({
      where: { evaluationId: id },
    });
    if (!evaluation) {
      throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
    }
    assertEmployeeAccess(req, evaluation.employeeId, "performance:evaluations:read", { hideResource: true });
    if (
      evaluation.status === "Draft" &&
      !req.performancePrincipal.permissions.includes("performance:evaluations:drafts:read")
    ) {
      throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
    }

    res.json({
      success: true,
      message: "Performance evaluation retrieved successfully",
      data: hideEvaluatorNotes(req, evaluation),
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { createEvaluation, getEvaluations, getEvaluationById };
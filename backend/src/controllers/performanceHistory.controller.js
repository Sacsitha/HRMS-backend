const models = require("../models");
const AppError = require("../utils/AppError");
const { assertEmployeeAccess } = require("../middleware/performanceAuthorization");
const {
  assertAllowedFields,
  parsePositiveInteger,
  parseDateOnly,
  getPagination,
} = require("../utils/requestValidation");

// History contains submitted evaluations only, and sensitive notes/feedback are projected by permission.
const buildEvaluationFilters = (employeeId, query) => {
  assertAllowedFields(
    query,
    ["from", "to", "periodLabel", "evaluationId", "page", "limit"],
    "History query"
  );
  const where = { employeeId, status: "Submitted" };

  if (query.evaluationId !== undefined) {
    where.evaluationId = parsePositiveInteger(query.evaluationId, "evaluationId");
  }
  if (query.periodLabel !== undefined) {
    if (
      typeof query.periodLabel !== "string" ||
      query.periodLabel.trim().length === 0 ||
      query.periodLabel.length > 50
    ) {
      throw new AppError("periodLabel must be a non-empty string of at most 50 characters", 400, "INVALID_QUERY");
    }
    where.periodLabel = query.periodLabel.trim();
  }
  if (query.from !== undefined || query.to !== undefined) {
    const range = {};
    if (query.from !== undefined) range.gte = parseDateOnly(query.from, "from", 400);
    if (query.to !== undefined) {
      range.lte = parseDateOnly(query.to, "to", 400);
      range.lte.setUTCHours(23, 59, 59, 999);
    }
    if (range.gte && range.lte && range.gte > range.lte) {
      throw new AppError("from cannot be after to", 400, "INVALID_QUERY");
    }
    where.createdAt = range;
  }

  return where;
};

const evaluationSelect = (principal, includeFeedback) => {
  const canReadNotes = principal.permissions.includes("performance:evaluations:notes:read");
  return {
    evaluationId: true,
    employeeId: true,
    periodLabel: true,
    workQuality: true,
    productivity: true,
    teamwork: true,
    communication: true,
    overallRating: true,
    status: true,
    evaluatedBy: true,
    submittedAt: true,
    createdAt: true,
    updatedAt: true,
    strengths: canReadNotes,
    improvementAreas: canReadNotes,
    feedbacks: includeFeedback && principal.permissions.includes("performance:feedback:read")
      ? { orderBy: { createdAt: "desc" } }
      : undefined,
  };
};

const getEmployeeHistory = async (req, res, next) => {
  try {
    const employeeId = parsePositiveInteger(req.params.employeeId, "employeeId");
    assertEmployeeAccess(req, employeeId, "performance:history:read", { hideResource: true });

    const employee = await models.employee.findBy({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const { page, limit } = getPagination(req.query);
    const where = buildEvaluationFilters(employeeId, req.query);
    const canReadFeedback = req.performancePrincipal.permissions.includes("performance:feedback:read");

    const [items, total, ratingSummary, goalGroups, feedbackGroups] = await Promise.all([
      models.performanceEvaluation.list({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: "desc" }, { evaluationId: "desc" }],
        select: evaluationSelect(req.performancePrincipal, true),
      }),
      models.performanceEvaluation.count({ where }),
      models.performanceEvaluation.aggregate({
        where,
        _avg: { overallRating: true },
      }),
      models.performanceGoal.group({
        by: ["status"],
        where: { employeeId },
        _count: { _all: true },
      }),
      canReadFeedback
        ? models.performanceFeedback.group({
            by: ["type"],
            where: { employeeId },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

    const goalCounts = { NotStarted: 0, InProgress: 0, Completed: 0, Cancelled: 0 };
    for (const row of goalGroups) goalCounts[row.status] = row._count._all;

    const feedbackCounts = canReadFeedback ? { Strength: 0, Improvement: 0, General: 0 } : null;
    for (const row of feedbackGroups) feedbackCounts[row.type] = row._count._all;

    const evaluatorIds = [...new Set(items.map(({ evaluatedBy }) => evaluatedBy).filter(Boolean))];
    const evaluators = evaluatorIds.length > 0
      ? await prisma.employee.findMany({
        where: { employeeId: { in: evaluatorIds } },
        select: { employeeId: true, fullName: true },
      })
      : [];
    const evaluatorNames = new Map(evaluators.map(({ employeeId: id, fullName }) => [id, fullName]));
    const evaluations = items.map((item) => ({
      ...item,
      reviewerName: evaluatorNames.get(item.evaluatedBy) ?? "Manager",
    }));
    const average = ratingSummary._avg.overallRating;
    res.json({
      success: true,
      message: "Performance history retrieved successfully",
      data: {
        employeeId,
        summary: {
          evaluationCount: total,
          averageOverallRating: average === null ? null : Math.round(Number(average) * 100) / 100,
          goalCounts,
          feedbackCounts,
        },
        evaluations,
        page,
        limit,
        total,
      },
    });
  } catch (err) {
    next(err);
  }
};

const getEmployeeEvaluation = async (req, res, next) => {
  try {
    const employeeId = parsePositiveInteger(req.params.employeeId, "employeeId");
    const evaluationId = parsePositiveInteger(req.params.evaluationId, "evaluationId");
    assertEmployeeAccess(req, employeeId, "performance:history:read", { hideResource: true });

    const evaluation = await models.performanceEvaluation.findFirst({
      where: { evaluationId, employeeId, status: "Submitted" },
      select: evaluationSelect(req.performancePrincipal, true),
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

const getMyEmployeeHistory = (req, res, next) => {
  const employeeId = req.performancePrincipal.employeeId;
  if (!Number.isSafeInteger(employeeId) || employeeId < 1) {
    return next(new AppError("An employee identity is required", 403, "EMPLOYEE_IDENTITY_REQUIRED"));
  }
  req.params.employeeId = String(employeeId);
  return getEmployeeHistory(req, res, next);
};

module.exports = {
  getEmployeeHistory,
  getEmployeeEvaluation,
  getMyEmployeeHistory,
  buildEvaluationFilters,
};

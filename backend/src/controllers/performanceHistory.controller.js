const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");

const parseEmployeeId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid employee id", 400, "INVALID_ID");
  }
  return id;
};

const getPaging = (query) => {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
  return { page, limit };
};

const parseDate = (value, name) => {
  const date = new Date(value);
  if (typeof value !== "string" || Number.isNaN(date.getTime())) {
    throw new AppError(`${name} must be a valid date (YYYY-MM-DD)`, 400, "INVALID_QUERY");
  }
  return date;
};

// Builds the "where" object for evaluations from the filter query parameters:
// from, to (submission date), periodLabel, evaluationId and includeDrafts
const buildEvaluationFilters = (employeeId, query) => {
  const where = { employeeId };

  // Drafts are hidden unless includeDrafts=true is sent
  if (query.includeDrafts !== undefined && !["true", "false"].includes(query.includeDrafts)) {
    throw new AppError("includeDrafts must be true or false", 400, "INVALID_QUERY");
  }
  if (query.includeDrafts !== "true") {
    where.status = "Submitted";
  }

  if (query.evaluationId !== undefined) {
    const evaluationId = Number(query.evaluationId);
    if (!Number.isInteger(evaluationId) || evaluationId <= 0) {
      throw new AppError("evaluationId must be a positive integer", 400, "INVALID_QUERY");
    }
    where.evaluationId = evaluationId;
  }

  if (query.periodLabel !== undefined) {
    where.periodLabel = String(query.periodLabel);
  }

  if (query.from !== undefined || query.to !== undefined) {
    const range = {};
    if (query.from !== undefined) range.gte = parseDate(query.from, "from");
    if (query.to !== undefined) {
      const to = parseDate(query.to, "to");
      // Include the whole "to" day
      to.setUTCHours(23, 59, 59, 999);
      range.lte = to;
    }
    if (range.gte && range.lte && range.gte > range.lte) {
      throw new AppError("from cannot be after to", 400, "INVALID_QUERY");
    }
    where.createdAt = range;
  }

  return where;
};

// HISTORY: previous evaluations of one employee (newest first), with a summary of goals and feedbacks
const getEmployeeHistory = async (req, res, next) => {
  try {
    const employeeId = parseEmployeeId(req.params.employeeId);

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const { page, limit } = getPaging(req.query);
    const where = buildEvaluationFilters(employeeId, req.query);

    const [items, total, ratingSummary, goalGroups, feedbackGroups] = await Promise.all([
      prisma.performanceEvaluation.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: "desc" }, { evaluationId: "desc" }],
        include: { feedbacks: { orderBy: { createdAt: "desc" } } },
      }),
      prisma.performanceEvaluation.count({ where }),
      prisma.performanceEvaluation.aggregate({
        where,
        _avg: { overallRating: true },
      }),
      prisma.performanceGoal.groupBy({
        by: ["status"],
        where: { employeeId },
        _count: { _all: true },
      }),
      prisma.performanceFeedback.groupBy({
        by: ["type"],
        where: { employeeId },
        _count: { _all: true },
      }),
    ]);

    const goalCounts = { NotStarted: 0, InProgress: 0, Completed: 0, Cancelled: 0 };
    for (const row of goalGroups) goalCounts[row.status] = row._count._all;

    const feedbackCounts = { Strength: 0, Improvement: 0, General: 0 };
    for (const row of feedbackGroups) feedbackCounts[row.type] = row._count._all;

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
        evaluations: items,
        page,
        limit,
        total,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ONE EVALUATION: a single submitted evaluation of the employee, with its feedbacks
const getEmployeeEvaluation = async (req, res, next) => {
  try {
    const employeeId = parseEmployeeId(req.params.employeeId);
    const evaluationId = Number(req.params.evaluationId);
    if (!Number.isInteger(evaluationId) || evaluationId <= 0) {
      throw new AppError("Invalid evaluation id", 400, "INVALID_ID");
    }

    const evaluation = await prisma.performanceEvaluation.findFirst({
      // Matching the employee as well makes sure an employee never reads someone else's evaluation
      where: { evaluationId, employeeId, status: "Submitted" },
      include: { feedbacks: { orderBy: { createdAt: "desc" } } },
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

module.exports = { getEmployeeHistory, getEmployeeEvaluation };
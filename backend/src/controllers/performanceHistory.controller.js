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

// HISTORY: previous evaluations of one employee (newest first), with a summary of goals and feedbacks
const getEmployeeHistory = async (req, res, next) => {
  try {
    const employeeId = parseEmployeeId(req.params.employeeId);

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const { page, limit } = getPaging(req.query);

    // Only submitted evaluations are part of the history. Drafts are not finished yet.
    const where = { employeeId, status: "Submitted" };

    const [items, total, ratingSummary, goalGroups, feedbackGroups] = await Promise.all([
      prisma.performanceEvaluation.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ submittedAt: "desc" }, { evaluationId: "desc" }],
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
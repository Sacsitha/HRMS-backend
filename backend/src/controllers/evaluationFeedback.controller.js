const models = require("../models");
const AppError = require("../utils/AppError");
const { assertEmployeeAccess } = require("../middleware/performanceAuthorization");
const { parsePositiveInteger, getPagination } = require("../utils/requestValidation");

// Compute type counts over the full evaluation feedback set rather than only the returned page.
const getEvaluationFeedbacks = async (req, res, next) => {
  try {
    const evaluationId = parsePositiveInteger(req.params.id, "evaluation id");

    const evaluation = await models.performanceEvaluation.findBy({
      where: { evaluationId },
      select: {
        evaluationId: true,
        employeeId: true,
        periodLabel: true,
        overallRating: true,
        status: true,
      },
    });
    if (!evaluation) {
      throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
    }
    assertEmployeeAccess(req, evaluation.employeeId, "performance:feedback:read", { hideResource: true });

    const { page, limit } = getPagination(req.query);
    const where = { evaluationId };
    const [items, total, grouped] = await Promise.all([
      models.performanceFeedback.list({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: "desc" }, { feedbackId: "desc" }],
      }),
      models.performanceFeedback.count({ where }),
      models.performanceFeedback.group({
        by: ["type"],
        where,
        _count: { _all: true },
      }),
    ]);

    const typeCounts = { Strength: 0, Improvement: 0, General: 0 };
    for (const row of grouped) typeCounts[row.type] = row._count._all;

    res.json({
      success: true,
      message: "Evaluation feedbacks retrieved successfully",
      data: { evaluation, typeCounts, total, items, page, limit },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getEvaluationFeedbacks };
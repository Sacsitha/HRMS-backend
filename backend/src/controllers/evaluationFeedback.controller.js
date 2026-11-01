const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");

// READ: all feedbacks linked to one evaluation, with a count per type
const getEvaluationFeedbacks = async (req, res, next) => {
  try {
    const evaluationId = Number(req.params.id);
    if (!Number.isInteger(evaluationId) || evaluationId <= 0) {
      throw new AppError("Invalid evaluation id", 400, "INVALID_ID");
    }

    const evaluation = await prisma.performanceEvaluation.findUnique({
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

    const items = await prisma.performanceFeedback.findMany({
      where: { evaluationId },
      orderBy: { createdAt: "desc" },
    });

    const typeCounts = { Strength: 0, Improvement: 0, General: 0 };
    for (const item of items) {
      typeCounts[item.type] += 1;
    }

    res.json({
      success: true,
      message: "Evaluation feedbacks retrieved successfully",
      data: { evaluation, typeCounts, total: items.length, items },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getEvaluationFeedbacks };
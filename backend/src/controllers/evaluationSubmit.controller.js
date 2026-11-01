const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { CRITERIA } = require("../utils/evaluationCriteria");

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid evaluation id", 400, "INVALID_ID");
  }
  return id;
};

// SUBMIT: lock a Draft evaluation. After this it can no longer be changed.
const submitEvaluation = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);

    const existing = await prisma.performanceEvaluation.findUnique({
      where: { evaluationId: id },
    });
    if (!existing) {
      throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
    }
    if (existing.status === "Submitted") {
      throw new AppError(
        "This evaluation is already submitted",
        409,
        "EVALUATION_ALREADY_SUBMITTED"
      );
    }

    // Every criterion must be rated before submitting
    const unrated = CRITERIA.filter((name) => existing[name] < 1);
    if (unrated.length > 0) {
      throw new AppError(
        `Rate all criteria before submitting. Missing: ${unrated.join(", ")}`,
        422,
        "EVALUATION_INCOMPLETE"
      );
    }

    // Updating only while still Draft protects against two submissions at the same time
    const result = await prisma.performanceEvaluation.updateMany({
      where: { evaluationId: id, status: "Draft" },
      data: { status: "Submitted", submittedAt: new Date() },
    });
    if (result.count === 0) {
      throw new AppError(
        "This evaluation is already submitted",
        409,
        "EVALUATION_ALREADY_SUBMITTED"
      );
    }

    const submitted = await prisma.performanceEvaluation.findUnique({
      where: { evaluationId: id },
    });

    res.json({
      success: true,
      message: "Performance evaluation submitted successfully",
      data: submitted,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE: only a Draft evaluation can be deleted. A submitted evaluation is kept as a record.
const deleteEvaluation = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);

    const existing = await prisma.performanceEvaluation.findUnique({
      where: { evaluationId: id },
    });
    if (!existing) {
      throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
    }
    if (existing.status === "Submitted") {
      throw new AppError(
        "A submitted evaluation cannot be deleted",
        409,
        "EVALUATION_ALREADY_SUBMITTED"
      );
    }

    await prisma.performanceEvaluation.delete({ where: { evaluationId: id } });

    res.json({
      success: true,
      message: "Draft evaluation deleted successfully",
      data: null,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { submitEvaluation, deleteEvaluation };
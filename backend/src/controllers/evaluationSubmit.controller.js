const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { CRITERIA } = require("../utils/evaluationCriteria");
const {
  assertEmployeeAccess,
  assertNotSelfReview,
  assertEvaluationEditor,
  requireEmployeeActor,
} = require("../middleware/performanceAuthorization");
const { assertAllowedFields, parsePositiveInteger } = require("../utils/requestValidation");

// SUBMIT: lock a Draft evaluation. After this it can no longer be changed.
const submitEvaluation = async (req, res, next) => {
  try {
    const id = parsePositiveInteger(req.params.id, "evaluation id");
    assertAllowedFields(req.body || {}, [], "Submission");

    const submitted = await prisma.$transaction(async (tx) => {
      const existing = await tx.performanceEvaluation.findUnique({
        where: { evaluationId: id },
      });
      if (!existing) {
        throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
      }
      assertEmployeeAccess(req, existing.employeeId, "performance:evaluations:write", {
        requireActor: true,
        hideResource: true,
      });
      assertNotSelfReview(req, existing.employeeId);
      await requireEmployeeActor(req, tx);
      assertEvaluationEditor(req, existing);
      if (existing.status === "Submitted") {
        throw new AppError(
          "This evaluation is already submitted",
          409,
          "EVALUATION_ALREADY_SUBMITTED"
        );
      }

      const unrated = CRITERIA.filter((name) => existing[name] < 1);
      if (unrated.length > 0) {
        throw new AppError(
          `Rate all criteria before submitting. Missing: ${unrated.join(", ")}`,
          422,
          "EVALUATION_INCOMPLETE"
        );
      }

      const result = await tx.performanceEvaluation.updateMany({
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
      return tx.performanceEvaluation.findUnique({ where: { evaluationId: id } });
    }, { isolationLevel: "Serializable" });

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
    const id = parsePositiveInteger(req.params.id, "evaluation id");
    assertAllowedFields(req.body || {}, [], "Evaluation deletion");

    await prisma.$transaction(async (tx) => {
      const existing = await tx.performanceEvaluation.findUnique({
        where: { evaluationId: id },
      });
      if (!existing) {
        throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
      }
      assertEmployeeAccess(req, existing.employeeId, "performance:evaluations:write", {
        requireActor: true,
        hideResource: true,
      });
      await requireEmployeeActor(req, tx);
      assertEvaluationEditor(req, existing);
      if (existing.status === "Submitted") {
        throw new AppError(
          "A submitted evaluation cannot be deleted",
          409,
          "EVALUATION_ALREADY_SUBMITTED"
        );
      }

      const result = await tx.performanceEvaluation.deleteMany({
        where: { evaluationId: id, status: "Draft" },
      });
      if (result.count === 0) {
        throw new AppError(
          "A submitted evaluation cannot be deleted",
          409,
          "EVALUATION_ALREADY_SUBMITTED"
        );
      }
    }, { isolationLevel: "Serializable" });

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
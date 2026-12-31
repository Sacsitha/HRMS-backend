const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
  CRITERIA,
  validateRatings,
  calculateOverallRating,
} = require("../utils/evaluationCriteria");
const {
  assertEmployeeAccess,
  assertNotSelfReview,
  assertEvaluationEditor,
  requireEmployeeActor,
} = require("../middleware/performanceAuthorization");
const { assertAllowedFields, parsePositiveInteger } = require("../utils/requestValidation");

// UPDATE: set ratings and comments of a Draft evaluation (send only the fields you want to change)
const updateEvaluation = async (req, res, next) => {
  try {
    const id = parsePositiveInteger(req.params.id, "evaluation id");
    const body = req.body || {};
    assertAllowedFields(body, [...CRITERIA, "strengths", "improvementAreas"], "Evaluation");

    const message = validateRatings(body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    for (const field of ["strengths", "improvementAreas"]) {
      if (body[field] !== undefined && body[field] !== null && typeof body[field] !== "string") {
        throw new AppError(`${field} must be a string`, 422, "VALIDATION_ERROR");
      }
    }

    const changing = [...CRITERIA, "strengths", "improvementAreas"].some(
      (name) => body[name] !== undefined
    );
    if (!changing) {
      throw new AppError(
        "Send at least one field to update: a rating, strengths or improvementAreas",
        422,
        "VALIDATION_ERROR"
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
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
      if (existing.status !== "Draft") {
        throw new AppError(
          "A submitted evaluation cannot be changed",
          409,
          "EVALUATION_ALREADY_SUBMITTED"
        );
      }

      const ratings = {};
      for (const name of CRITERIA) {
        ratings[name] = body[name] !== undefined ? body[name] : existing[name];
      }

      const result = await tx.performanceEvaluation.updateMany({
        where: { evaluationId: id, status: "Draft" },
        data: {
          ...ratings,
          overallRating: CRITERIA.every((name) => ratings[name] > 0)
            ? calculateOverallRating(ratings)
            : 0,
          strengths: body.strengths,
          improvementAreas: body.improvementAreas,
        },
      });
      if (result.count === 0) {
        throw new AppError(
          "Evaluation was finalized before the update completed",
          409,
          "EVALUATION_ALREADY_SUBMITTED"
        );
      }
      return tx.performanceEvaluation.findUnique({ where: { evaluationId: id } });
    }, { isolationLevel: "Serializable" });

    res.json({
      success: true,
      message: "Performance evaluation updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { updateEvaluation };
const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
  CRITERIA,
  validateRatings,
  calculateOverallRating,
} = require("../utils/evaluationCriteria");

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid evaluation id", 400, "INVALID_ID");
  }
  return id;
};

// UPDATE: set ratings and comments of a Draft evaluation (send only the fields you want to change)
const updateEvaluation = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const body = req.body;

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

    const existing = await prisma.performanceEvaluation.findUnique({
      where: { evaluationId: id },
    });
    if (!existing) {
      throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
    }
    if (existing.status !== "Draft") {
      throw new AppError(
        "A submitted evaluation cannot be changed",
        409,
        "EVALUATION_ALREADY_SUBMITTED"
      );
    }

    // Merge the new ratings with the saved ones
    const ratings = {};
    for (const name of CRITERIA) {
      ratings[name] = body[name] !== undefined ? body[name] : existing[name];
    }

    const updated = await prisma.performanceEvaluation.update({
      where: { evaluationId: id },
      data: {
        ...ratings,
        // Overall rating is 0 until every criterion has been rated
        overallRating: CRITERIA.every((name) => ratings[name] > 0)
          ? calculateOverallRating(ratings)
          : 0,
        strengths: body.strengths,
        improvementAreas: body.improvementAreas,
      },
    });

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
const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");

const FEEDBACK_TYPES = ["Strength", "Improvement", "General"];

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid feedback id", 400, "INVALID_ID");
  }
  return id;
};

// Validates the request body for create (isUpdate = false) and update (isUpdate = true)
const validateFeedback = (body, isUpdate = false) => {
  const { employeeId, evaluationId, type, comment } = body;

  if (isUpdate && employeeId !== undefined) return "employeeId cannot be changed";
  if (isUpdate && evaluationId !== undefined) return "evaluationId cannot be changed";
  if (!isUpdate) {
    if (!Number.isInteger(employeeId)) return "employeeId must be an integer";
    if (comment === undefined) return "comment is required";
    if (evaluationId !== undefined && evaluationId !== null && !Number.isInteger(evaluationId)) {
      return "evaluationId must be an integer";
    }
  }

  if (type !== undefined && !FEEDBACK_TYPES.includes(type)) {
    return `type must be one of: ${FEEDBACK_TYPES.join(", ")}`;
  }
  if (comment !== undefined && (typeof comment !== "string" || comment.trim() === "")) {
    return "comment must be a non-empty string";
  }
  if (typeof comment === "string" && comment.length > 2000) {
    return "comment must be at most 2000 characters";
  }
  return null;
};

// Feedback linked to a submitted evaluation is locked, like the evaluation itself
const assertNotLocked = (feedback) => {
  if (feedback.evaluation && feedback.evaluation.status === "Submitted") {
    throw new AppError(
      "Feedback linked to a submitted evaluation cannot be changed",
      409,
      "EVALUATION_ALREADY_SUBMITTED"
    );
  }
};

// CREATE: record feedback for an employee, optionally linked to one of their evaluations
const createFeedback = async (req, res, next) => {
  try {
    const message = validateFeedback(req.body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { employeeId, type = "General", comment } = req.body;
    const evaluationId = req.body.evaluationId ?? null;

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    if (evaluationId !== null) {
      const evaluation = await prisma.performanceEvaluation.findUnique({
        where: { evaluationId },
      });
      if (!evaluation) {
        throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
      }
      // The evaluation must belong to the same employee as the feedback
      if (evaluation.employeeId !== employeeId) {
        throw new AppError(
          "This evaluation belongs to a different employee",
          422,
          "EVALUATION_EMPLOYEE_MISMATCH"
        );
      }
      if (evaluation.status === "Submitted") {
        throw new AppError(
          "Feedback cannot be added to a submitted evaluation",
          409,
          "EVALUATION_ALREADY_SUBMITTED"
        );
      }
    }

    const feedback = await prisma.performanceFeedback.create({
      data: { employeeId, evaluationId, type, comment: comment.trim() },
    });

    res.status(201).json({
      success: true,
      message: "Performance feedback recorded successfully",
      data: feedback,
    });
  } catch (err) {
    next(err);
  }
};

// READ all (filters: employeeId, evaluationId, type; paging: page, limit)
const getFeedbacks = async (req, res, next) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

    const where = {};
    for (const field of ["employeeId", "evaluationId"]) {
      if (req.query[field] !== undefined) {
        const value = Number(req.query[field]);
        if (!Number.isInteger(value)) {
          throw new AppError(`${field} must be an integer`, 400, "INVALID_QUERY");
        }
        where[field] = value;
      }
    }
    if (req.query.type !== undefined) {
      if (!FEEDBACK_TYPES.includes(req.query.type)) {
        throw new AppError(`type must be one of: ${FEEDBACK_TYPES.join(", ")}`, 400, "INVALID_QUERY");
      }
      where.type = req.query.type;
    }

    const [items, total] = await Promise.all([
      prisma.performanceFeedback.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
      }),
      prisma.performanceFeedback.count({ where }),
    ]);

    res.json({
      success: true,
      message: "Performance feedbacks retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

// READ one (includes a short summary of the linked evaluation)
const getFeedbackById = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const feedback = await prisma.performanceFeedback.findUnique({
      where: { feedbackId: id },
      include: {
        evaluation: {
          select: {
            evaluationId: true,
            periodLabel: true,
            overallRating: true,
            status: true,
          },
        },
      },
    });
    if (!feedback) throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");

    res.json({
      success: true,
      message: "Performance feedback retrieved successfully",
      data: feedback,
    });
  } catch (err) {
    next(err);
  }
};

// UPDATE: change the type or the comment (send only the fields you want to change)
const updateFeedback = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);

    const message = validateFeedback(req.body, true);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { type, comment } = req.body;
    if (type === undefined && comment === undefined) {
      throw new AppError("Send at least one field to update: type or comment", 422, "VALIDATION_ERROR");
    }

    const existing = await prisma.performanceFeedback.findUnique({
      where: { feedbackId: id },
      include: { evaluation: { select: { status: true } } },
    });
    if (!existing) throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");
    assertNotLocked(existing);

    const updated = await prisma.performanceFeedback.update({
      where: { feedbackId: id },
      data: {
        type,
        comment: comment !== undefined ? comment.trim() : undefined,
      },
    });

    res.json({
      success: true,
      message: "Performance feedback updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE
const deleteFeedback = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);

    const existing = await prisma.performanceFeedback.findUnique({
      where: { feedbackId: id },
      include: { evaluation: { select: { status: true } } },
    });
    if (!existing) throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");
    assertNotLocked(existing);

    await prisma.performanceFeedback.delete({ where: { feedbackId: id } });

    res.json({
      success: true,
      message: "Performance feedback deleted successfully",
      data: null,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createFeedback,
  getFeedbacks,
  getFeedbackById,
  updateFeedback,
  deleteFeedback,
};
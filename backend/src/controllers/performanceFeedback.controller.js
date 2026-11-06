const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
  assertEmployeeAccess,
  assertFeedbackAuthor,
  requireEmployeeActor,
} = require("../middleware/performanceAuthorization");
const {
  assertAllowedFields,
  isPositiveDatabaseInteger,
  parsePositiveInteger,
  getPagination,
} = require("../utils/requestValidation");

const FEEDBACK_TYPES = ["Strength", "Improvement", "General"];

// Validates the request body for create (isUpdate = false) and update (isUpdate = true)
const validateFeedback = (body, isUpdate = false) => {
  assertAllowedFields(
    body,
    isUpdate ? ["type", "comment"] : ["employeeId", "evaluationId", "type", "comment"],
    "Feedback"
  );
  const { employeeId, evaluationId, type, comment } = body;

  if (!isUpdate) {
    if (!isPositiveDatabaseInteger(employeeId)) return "employeeId must be a positive integer";
    if (comment === undefined) return "comment is required";
    if (evaluationId !== undefined && evaluationId !== null && !isPositiveDatabaseInteger(evaluationId)) {
      return "evaluationId must be a positive integer";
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
    const body = req.body || {};
    const message = validateFeedback(body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { employeeId, type = "General", comment } = body;
    const evaluationId = body.evaluationId ?? null;
    assertEmployeeAccess(req, employeeId, "performance:feedback:write", true);
    const actorEmployeeId = await requireEmployeeActor(req, prisma);

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const feedback = await prisma.$transaction(async (tx) => {
      if (evaluationId !== null) {
        const evaluation = await tx.performanceEvaluation.findUnique({
          where: { evaluationId },
        });
        if (!evaluation) {
          throw new AppError("Performance evaluation not found", 404, "EVALUATION_NOT_FOUND");
        }
        assertEmployeeAccess(req, evaluation.employeeId, "performance:feedback:write", {
          requireActor: true,
          hideResource: true,
        });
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

      return tx.performanceFeedback.create({
        data: {
          employeeId,
          evaluationId,
          type,
          comment: comment.trim(),
          givenBy: actorEmployeeId,
        },
      });
    }, { isolationLevel: "Serializable" });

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
    const { page, limit } = getPagination(req.query);

    if (req.query.employeeId === undefined) {
      throw new AppError("employeeId is required", 400, "INVALID_QUERY");
    }
    const employeeId = parsePositiveInteger(req.query.employeeId, "employeeId");
    assertEmployeeAccess(req, employeeId, "performance:feedback:read");
    const employee = await prisma.employee.findUnique({ where: { employeeId }, select: { employeeId: true } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");
    const where = { employeeId };
    if (req.query.evaluationId !== undefined) {
      where.evaluationId = parsePositiveInteger(req.query.evaluationId, "evaluationId");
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
    const id = parsePositiveInteger(req.params.id, "feedback id");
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
    assertEmployeeAccess(req, feedback.employeeId, "performance:feedback:read", { hideResource: true });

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
    const id = parsePositiveInteger(req.params.id, "feedback id");

    const body = req.body || {};
    const message = validateFeedback(body, true);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { type, comment } = body;
    if (type === undefined && comment === undefined) {
      throw new AppError("Send at least one field to update: type or comment", 422, "VALIDATION_ERROR");
    }

    const existing = await prisma.performanceFeedback.findUnique({
      where: { feedbackId: id },
      include: { evaluation: { select: { status: true } } },
    });
    if (!existing) throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");
    assertNotLocked(existing);
    assertEmployeeAccess(req, existing.employeeId, "performance:feedback:write", {
      requireActor: true,
      hideResource: true,
    });
    await requireEmployeeActor(req, prisma);
    assertFeedbackAuthor(req, existing);

    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.performanceFeedback.findUnique({
        where: { feedbackId: id },
        include: { evaluation: { select: { status: true } } },
      });
      if (!current) throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");
      assertNotLocked(current);
      assertFeedbackAuthor(req, current);
      const result = await tx.performanceFeedback.updateMany({
        where: { feedbackId: id },
        data: {
          type,
          comment: comment !== undefined ? comment.trim() : undefined,
        },
      });
      if (result.count === 0) {
        throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");
      }
      return tx.performanceFeedback.findUnique({ where: { feedbackId: id } });
    }, { isolationLevel: "Serializable" });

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
    const id = parsePositiveInteger(req.params.id, "feedback id");

    const existing = await prisma.performanceFeedback.findUnique({
      where: { feedbackId: id },
      include: { evaluation: { select: { status: true } } },
    });
    if (!existing) throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");
    assertNotLocked(existing);
    assertEmployeeAccess(req, existing.employeeId, "performance:feedback:write", {
      requireActor: true,
      hideResource: true,
    });
    await requireEmployeeActor(req, prisma);
    assertFeedbackAuthor(req, existing);

    await prisma.$transaction(async (tx) => {
      const current = await tx.performanceFeedback.findUnique({
        where: { feedbackId: id },
        include: { evaluation: { select: { status: true } } },
      });
      if (!current) throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");
      assertNotLocked(current);
      assertFeedbackAuthor(req, current);
      const result = await tx.performanceFeedback.deleteMany({
        where: { feedbackId: id },
      });
      if (result.count === 0) {
        throw new AppError("Performance feedback not found", 404, "FEEDBACK_NOT_FOUND");
      }
    }, { isolationLevel: "Serializable" });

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
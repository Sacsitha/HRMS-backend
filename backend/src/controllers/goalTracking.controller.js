const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");

const GOAL_STATUSES = ["NotStarted", "InProgress", "Completed", "Cancelled"];

// A goal only moves forward; completed and cancelled goals are final
const ALLOWED_TRANSITIONS = {
  NotStarted: ["InProgress", "Cancelled"],
  InProgress: ["Completed", "Cancelled"],
  Completed: [],
  Cancelled: [],
};

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid goal id", 400, "INVALID_ID");
  }
  return id;
};

// UPDATE STATUS
const updateGoalStatus = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const { status } = req.body;

    if (!GOAL_STATUSES.includes(status)) {
      throw new AppError(
        `status must be one of: ${GOAL_STATUSES.join(", ")}`,
        422,
        "VALIDATION_ERROR"
      );
    }

    const existing = await prisma.performanceGoal.findUnique({ where: { goalId: id } });
    if (!existing) throw new AppError("Performance goal not found", 404, "GOAL_NOT_FOUND");

    if (existing.status === status) {
      throw new AppError(`Goal is already ${status}`, 409, "INVALID_STATUS_TRANSITION");
    }
    if (!ALLOWED_TRANSITIONS[existing.status].includes(status)) {
      throw new AppError(
        `A goal cannot move from ${existing.status} to ${status}`,
        409,
        "INVALID_STATUS_TRANSITION"
      );
    }

    const data = { status };
    if (status === "Completed") {
      // A completed goal is always 100% and records when it was completed
      data.progress = 100;
      data.completedAt = new Date();
    }

    const updated = await prisma.performanceGoal.update({ where: { goalId: id }, data });

    res.json({
      success: true,
      message: "Goal status updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

// UPDATE PROGRESS: only while the goal is InProgress
const updateGoalProgress = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    const { progress } = req.body;

    if (!Number.isInteger(progress) || progress < 0 || progress > 100) {
      throw new AppError("progress must be an integer between 0 and 100", 422, "VALIDATION_ERROR");
    }

    const existing = await prisma.performanceGoal.findUnique({ where: { goalId: id } });
    if (!existing) throw new AppError("Performance goal not found", 404, "GOAL_NOT_FOUND");

    if (existing.status !== "InProgress") {
      throw new AppError(
        "Progress can only be updated while the goal is InProgress",
        409,
        "INVALID_GOAL_STATE"
      );
    }

    const updated = await prisma.performanceGoal.update({
      where: { goalId: id },
      data: { progress },
    });

    res.json({
      success: true,
      message: "Goal progress updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { updateGoalStatus, updateGoalProgress };
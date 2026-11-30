const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
  assertEmployeeAccess,
  requireEmployeeActor,
} = require("../middleware/performanceAuthorization");
const { parsePositiveInteger, assertAllowedFields } = require("../utils/requestValidation");

const GOAL_STATUSES = ["NotStarted", "InProgress", "Completed", "Cancelled"];

// A goal only moves forward; completed and cancelled goals are final
const ALLOWED_TRANSITIONS = {
  NotStarted: ["InProgress", "Cancelled"],
  InProgress: ["Completed", "Cancelled"],
  Completed: [],
  Cancelled: [],
};

// UPDATE STATUS
const updateGoalStatus = async (req, res, next) => {
  try {
    const id = parsePositiveInteger(req.params.id, "goal id");
    const body = req.body || {};
    assertAllowedFields(body, ["status"], "Goal status");
    const { status } = body;

    if (!GOAL_STATUSES.includes(status)) {
      throw new AppError(
        `status must be one of: ${GOAL_STATUSES.join(", ")}`,
        422,
        "VALIDATION_ERROR"
      );
    }

    const existing = await prisma.performanceGoal.findUnique({ where: { goalId: id } });
    if (!existing) throw new AppError("Performance goal not found", 404, "GOAL_NOT_FOUND");
    assertEmployeeAccess(req, existing.employeeId, "performance:goals:write", {
      requireActor: true,
      hideResource: true,
    });
    await requireEmployeeActor(req, prisma);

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

    const result = await prisma.performanceGoal.updateMany({
      where: { goalId: id, status: existing.status },
      data,
    });
    if (result.count === 0) {
      throw new AppError("Goal status changed; reload and retry", 409, "GOAL_STATE_CHANGED");
    }
    const updated = await prisma.performanceGoal.findUnique({ where: { goalId: id } });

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
    const id = parsePositiveInteger(req.params.id, "goal id");
    const body = req.body || {};
    assertAllowedFields(body, ["progress"], "Goal progress");
    const { progress } = body;

    if (!Number.isInteger(progress) || progress < 0 || progress > 100) {
      throw new AppError("progress must be an integer between 0 and 100", 422, "VALIDATION_ERROR");
    }

    const existing = await prisma.performanceGoal.findUnique({ where: { goalId: id } });
    if (!existing) throw new AppError("Performance goal not found", 404, "GOAL_NOT_FOUND");
    assertEmployeeAccess(req, existing.employeeId, "performance:goals:write", {
      requireActor: true,
      hideResource: true,
    });
    await requireEmployeeActor(req, prisma);

    if (existing.status !== "InProgress") {
      throw new AppError(
        "Progress can only be updated while the goal is InProgress",
        409,
        "INVALID_GOAL_STATE"
      );
    }

    const result = await prisma.performanceGoal.updateMany({
      where: { goalId: id, status: "InProgress" },
      data: { progress },
    });
    if (result.count === 0) {
      throw new AppError("Goal status changed; reload and retry", 409, "GOAL_STATE_CHANGED");
    }
    const updated = await prisma.performanceGoal.findUnique({ where: { goalId: id } });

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
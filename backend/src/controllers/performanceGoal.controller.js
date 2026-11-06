const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
  assertEmployeeAccess,
  requireEmployeeActor,
} = require("../middleware/performanceAuthorization");
const {
  assertAllowedFields,
  isPositiveDatabaseInteger,
  parseDateOnly,
  parsePositiveInteger,
  getPagination,
} = require("../utils/requestValidation");

const GOAL_STATUSES = ["NotStarted", "InProgress", "Completed", "Cancelled"];
// Only goals in these statuses can still be edited
const OPEN_STATUSES = ["NotStarted", "InProgress"];

// Validates the request body for create (isUpdate = false) and update (isUpdate = true)
const validateGoal = (body, isUpdate = false) => {
  assertAllowedFields(
    body,
    isUpdate
      ? ["title", "description", "startDate", "dueDate"]
      : ["employeeId", "title", "description", "startDate", "dueDate"],
    "Goal"
  );
  const { employeeId, title, description, startDate, dueDate } = body;

  if (!isUpdate) {
    if (!isPositiveDatabaseInteger(employeeId)) return "employeeId must be a positive integer";
    if (title === undefined) return "title is required";
    if (startDate === undefined) return "startDate is required";
    if (dueDate === undefined) return "dueDate is required";
  }

  if (title !== undefined && (typeof title !== "string" || title.trim() === "" || title.trim().length > 200)) {
    return "title must be a non-empty string of at most 200 characters";
  }
  if (description !== undefined && description !== null && typeof description !== "string") {
    return "description must be a string";
  }
  return null;
};

// CREATE: assign a new goal to an employee (starts as NotStarted with 0 progress)
const createGoal = async (req, res, next) => {
  try {
    const body = req.body || {};
    const message = validateGoal(body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { employeeId, title, description, startDate, dueDate } = body;
    assertEmployeeAccess(req, employeeId, "performance:goals:write", true);
    const actorEmployeeId = await requireEmployeeActor(req, prisma);
    const start = parseDateOnly(startDate, "startDate");
    const due = parseDateOnly(dueDate, "dueDate");
    if (due < start) {
      throw new AppError("dueDate cannot be before startDate", 422, "VALIDATION_ERROR");
    }

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const goal = await prisma.performanceGoal.create({
      data: {
        employeeId,
        title: title.trim(),
        description: description ?? null,
        startDate: start,
        dueDate: due,
        assignedBy: actorEmployeeId,
      },
    });

    res.status(201).json({
      success: true,
      message: "Performance goal created successfully",
      data: goal,
    });
  } catch (err) {
    next(err);
  }
};

// READ all (filters: employeeId, status; paging: page, limit)
const getGoals = async (req, res, next) => {
  try {
    const { page, limit } = getPagination(req.query);

    if (req.query.employeeId === undefined) {
      throw new AppError("employeeId is required", 400, "INVALID_QUERY");
    }
    const employeeId = parsePositiveInteger(req.query.employeeId, "employeeId");
    assertEmployeeAccess(req, employeeId, "performance:goals:read");
    const employee = await prisma.employee.findUnique({ where: { employeeId }, select: { employeeId: true } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");
    const where = { employeeId };
    if (req.query.status !== undefined) {
      if (!GOAL_STATUSES.includes(req.query.status)) {
        throw new AppError(`status must be one of: ${GOAL_STATUSES.join(", ")}`, 400, "INVALID_QUERY");
      }
      where.status = req.query.status;
    }

    const [items, total] = await Promise.all([
      prisma.performanceGoal.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { dueDate: "asc" },
      }),
      prisma.performanceGoal.count({ where }),
    ]);

    res.json({
      success: true,
      message: "Performance goals retrieved successfully",
      data: { items, page, limit, total },
    });
  } catch (err) {
    next(err);
  }
};

// READ one
const getGoalById = async (req, res, next) => {
  try {
    const id = parsePositiveInteger(req.params.id, "goal id");
    const goal = await prisma.performanceGoal.findUnique({ where: { goalId: id } });
    if (!goal) throw new AppError("Performance goal not found", 404, "GOAL_NOT_FOUND");
    assertEmployeeAccess(req, goal.employeeId, "performance:goals:read", { hideResource: true });

    res.json({
      success: true,
      message: "Performance goal retrieved successfully",
      data: goal,
    });
  } catch (err) {
    next(err);
  }
};

// UPDATE: title, description, startDate, dueDate (status and progress have their own endpoints)
const updateGoal = async (req, res, next) => {
  try {
    const id = parsePositiveInteger(req.params.id, "goal id");

    const body = req.body || {};
    const message = validateGoal(body, true);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { title, description, startDate, dueDate } = body;
    if (title === undefined && description === undefined && startDate === undefined && dueDate === undefined) {
      throw new AppError(
        "Send at least one field to update: title, description, startDate or dueDate",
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
    if (!OPEN_STATUSES.includes(existing.status)) {
      throw new AppError("Completed or cancelled goals cannot be edited", 409, "GOAL_NOT_EDITABLE");
    }

    // Check the dates together with the values that are not being changed
    const start = startDate !== undefined ? parseDateOnly(startDate, "startDate") : existing.startDate;
    const due = dueDate !== undefined ? parseDateOnly(dueDate, "dueDate") : existing.dueDate;
    if (due < start) {
      throw new AppError("dueDate cannot be before startDate", 422, "VALIDATION_ERROR");
    }

    const result = await prisma.performanceGoal.updateMany({
      where: { goalId: id, status: existing.status },
      data: {
        title: title !== undefined ? title.trim() : undefined,
        description,
        startDate: startDate !== undefined ? start : undefined,
        dueDate: dueDate !== undefined ? due : undefined,
      },
    });
    if (result.count === 0) {
      throw new AppError("Goal status changed; reload and retry", 409, "GOAL_STATE_CHANGED");
    }
    const updated = await prisma.performanceGoal.findUnique({ where: { goalId: id } });

    res.json({
      success: true,
      message: "Performance goal updated successfully",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { createGoal, getGoals, getGoalById, updateGoal };
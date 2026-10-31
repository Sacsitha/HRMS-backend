const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");

const GOAL_STATUSES = ["NotStarted", "InProgress", "Completed", "Cancelled"];
// Only goals in these statuses can still be edited
const OPEN_STATUSES = ["NotStarted", "InProgress"];

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("Invalid goal id", 400, "INVALID_ID");
  }
  return id;
};

const isValidDate = (value) =>
  typeof value === "string" && !Number.isNaN(new Date(value).getTime());

// Validates the request body for create (isUpdate = false) and update (isUpdate = true)
const validateGoal = (body, isUpdate = false) => {
  const { employeeId, title, description, startDate, dueDate } = body;

  if (isUpdate && employeeId !== undefined) return "employeeId cannot be changed";
  if (!isUpdate) {
    if (!Number.isInteger(employeeId)) return "employeeId must be an integer";
    if (title === undefined) return "title is required";
    if (startDate === undefined) return "startDate is required";
    if (dueDate === undefined) return "dueDate is required";
  }

  if (title !== undefined && (typeof title !== "string" || title.trim() === "" || title.length > 200)) {
    return "title must be a non-empty string of at most 200 characters";
  }
  if (description !== undefined && description !== null && typeof description !== "string") {
    return "description must be a string";
  }
  if (startDate !== undefined && !isValidDate(startDate)) {
    return "startDate must be a valid date (YYYY-MM-DD)";
  }
  if (dueDate !== undefined && !isValidDate(dueDate)) {
    return "dueDate must be a valid date (YYYY-MM-DD)";
  }
  return null;
};

// CREATE: assign a new goal to an employee (starts as NotStarted with 0 progress)
const createGoal = async (req, res, next) => {
  try {
    const message = validateGoal(req.body);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { employeeId, title, description, startDate, dueDate } = req.body;
    const start = new Date(startDate);
    const due = new Date(dueDate);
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
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

    const where = {};
    if (req.query.employeeId !== undefined) {
      const employeeId = Number(req.query.employeeId);
      if (!Number.isInteger(employeeId)) {
        throw new AppError("employeeId must be an integer", 400, "INVALID_QUERY");
      }
      where.employeeId = employeeId;
    }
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
    const id = parseId(req.params.id);
    const goal = await prisma.performanceGoal.findUnique({ where: { goalId: id } });
    if (!goal) throw new AppError("Performance goal not found", 404, "GOAL_NOT_FOUND");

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
    const id = parseId(req.params.id);

    const message = validateGoal(req.body, true);
    if (message) throw new AppError(message, 422, "VALIDATION_ERROR");

    const { title, description, startDate, dueDate } = req.body;
    if (title === undefined && description === undefined && startDate === undefined && dueDate === undefined) {
      throw new AppError(
        "Send at least one field to update: title, description, startDate or dueDate",
        422,
        "VALIDATION_ERROR"
      );
    }

    const existing = await prisma.performanceGoal.findUnique({ where: { goalId: id } });
    if (!existing) throw new AppError("Performance goal not found", 404, "GOAL_NOT_FOUND");
    if (!OPEN_STATUSES.includes(existing.status)) {
      throw new AppError("Completed or cancelled goals cannot be edited", 409, "GOAL_NOT_EDITABLE");
    }

    // Check the dates together with the values that are not being changed
    const start = startDate !== undefined ? new Date(startDate) : existing.startDate;
    const due = dueDate !== undefined ? new Date(dueDate) : existing.dueDate;
    if (due < start) {
      throw new AppError("dueDate cannot be before startDate", 422, "VALIDATION_ERROR");
    }

    const updated = await prisma.performanceGoal.update({
      where: { goalId: id },
      data: {
        title: title !== undefined ? title.trim() : undefined,
        description,
        startDate: startDate !== undefined ? start : undefined,
        dueDate: dueDate !== undefined ? due : undefined,
      },
    });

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
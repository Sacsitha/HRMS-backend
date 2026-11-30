const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { assertEmployeeAccess } = require("../middleware/performanceAuthorization");
const { getPagination, parsePositiveInteger } = require("../utils/requestValidation");

const GOAL_STATUSES = ["NotStarted", "InProgress", "Completed", "Cancelled"];

// READ: all goals of one employee, with a progress summary
const getEmployeeGoals = async (req, res, next) => {
  try {
    const employeeId = parsePositiveInteger(req.params.employeeId, "employeeId");
    assertEmployeeAccess(req, employeeId, "performance:goals:read", { hideResource: true });

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const { page, limit } = getPagination(req.query);

    const where = { employeeId };
    if (req.query.status !== undefined) {
      if (!GOAL_STATUSES.includes(req.query.status)) {
        throw new AppError(`status must be one of: ${GOAL_STATUSES.join(", ")}`, 400, "INVALID_QUERY");
      }
      where.status = req.query.status;
    }

    const [items, total, grouped, overall] = await Promise.all([
      prisma.performanceGoal.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { dueDate: "asc" },
      }),
      prisma.performanceGoal.count({ where }),
      // The summary always covers all goals of the employee, not only the filtered ones
      prisma.performanceGoal.groupBy({
        by: ["status"],
        where: { employeeId },
        _count: { _all: true },
      }),
      prisma.performanceGoal.aggregate({
        where: { employeeId },
        _avg: { progress: true },
      }),
    ]);

    const statusCounts = { NotStarted: 0, InProgress: 0, Completed: 0, Cancelled: 0 };
    let totalGoals = 0;
    for (const row of grouped) {
      statusCounts[row.status] = row._count._all;
      totalGoals += row._count._all;
    }

    res.json({
      success: true,
      message: "Employee goals retrieved successfully",
      data: {
        employeeId,
        summary: {
          totalGoals,
          statusCounts,
          averageProgress: Math.round((overall._avg.progress ?? 0) * 100) / 100,
        },
        items,
        page,
        limit,
        total,
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getEmployeeGoals };
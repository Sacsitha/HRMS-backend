const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");

const GOAL_STATUSES = ["NotStarted", "InProgress", "Completed", "Cancelled"];

// READ: all goals of one employee, with a progress summary
const getEmployeeGoals = async (req, res, next) => {
  try {
    const employeeId = Number(req.params.employeeId);
    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      throw new AppError("Invalid employee id", 400, "INVALID_ID");
    }

    const employee = await prisma.employee.findUnique({ where: { employeeId } });
    if (!employee) throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");

    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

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
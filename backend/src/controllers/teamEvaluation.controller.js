const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { assertAllowedFields, getPagination } = require("../utils/requestValidation");

const currentPeriod = (date = new Date()) => (
  `${date.getUTCFullYear()}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`
);

const validatePeriodLabel = (value) => {
  if (typeof value !== "string" || value.trim() === "" || value.trim().length > 50) {
    throw new AppError("periodLabel must be a non-empty string of at most 50 characters", 400, "INVALID_QUERY");
  }
  return value.trim();
};

const getTeamEvaluations = async (req, res, next) => {
  try {
    const principal = req.performancePrincipal;
    assertAllowedFields(req.query, ["periodLabel", "page", "limit"], "Team review query");
    const periodLabel = req.query.periodLabel === undefined
      ? currentPeriod()
      : validatePeriodLabel(req.query.periodLabel);
    const { page, limit } = getPagination(req.query);
    const reportIds = (principal.employeeIds ?? [])
      .filter((employeeId) => employeeId !== principal.employeeId);
    const employeeWhere = { isActive: true };
    if (principal.employeeId) {
      employeeWhere.AND = [{ employeeId: { not: principal.employeeId } }];
    }
    if (principal.allEmployees !== true) {
      employeeWhere.employeeId = { in: reportIds };
    }

    const [employees, total, periodRows] = await Promise.all([
      prisma.employee.findMany({
        where: employeeWhere,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ fullName: "asc" }, { employeeId: "asc" }],
        select: {
          employeeId: true,
          fullName: true,
          department: { select: { name: true } },
        },
      }),
      prisma.employee.count({ where: employeeWhere }),
      reportIds.length > 0 || principal.allEmployees === true
        ? prisma.performanceEvaluation.findMany({
          where: {
            employee: { is: employeeWhere },
            status: principal.permissions.includes("performance:evaluations:drafts:read")
              ? undefined
              : "Submitted",
          },
          distinct: ["periodLabel"],
          orderBy: { periodLabel: "desc" },
          select: { periodLabel: true },
        })
        : Promise.resolve([]),
    ]);

    const employeeIds = employees.map(({ employeeId }) => employeeId);
    const evaluations = employeeIds.length > 0
      ? await prisma.performanceEvaluation.findMany({
        where: {
          employeeId: { in: employeeIds },
          periodLabel,
          ...(principal.permissions.includes("performance:evaluations:drafts:read")
            ? {}
            : { status: "Submitted" }),
        },
        orderBy: [{ createdAt: "desc" }, { evaluationId: "desc" }],
        select: {
          evaluationId: true,
          employeeId: true,
          periodLabel: true,
          workQuality: true,
          productivity: true,
          teamwork: true,
          communication: true,
          overallRating: true,
          strengths: principal.permissions.includes("performance:evaluations:notes:read"),
          status: true,
          evaluatedBy: true,
        },
      })
      : [];
    const evaluationByEmployee = new Map();
    for (const evaluation of evaluations) {
      if (!evaluationByEmployee.has(evaluation.employeeId)) {
        evaluationByEmployee.set(evaluation.employeeId, evaluation);
      }
    }

    const items = employees.map((employee) => {
      const evaluation = evaluationByEmployee.get(employee.employeeId);
      const isSubmitted = evaluation?.status === "Submitted";
      const canReadDrafts = principal.permissions.includes("performance:evaluations:drafts:read");
      return {
        employeeId: employee.employeeId,
        employeeName: employee.fullName || "Employee",
        departmentName: employee.department?.name ?? "Unassigned",
        periodLabel,
        evaluationId: evaluation && (isSubmitted || canReadDrafts) ? evaluation.evaluationId : null,
        status: isSubmitted ? "Reviewed" : "Pending",
        lastRating: isSubmitted ? Number(evaluation.overallRating) : null,
        ratings: evaluation && (isSubmitted || canReadDrafts)
          ? {
            workQuality: evaluation.workQuality,
            productivity: evaluation.productivity,
            teamwork: evaluation.teamwork,
            communication: evaluation.communication,
          }
          : null,
        comments: evaluation?.strengths ?? "",
        evaluatedBy: evaluation?.evaluatedBy ?? null,
      };
    });

    const periods = [...new Set([
      periodLabel,
      ...periodRows.map(({ periodLabel: label }) => label),
    ])].sort((first, second) => second.localeCompare(first));

    res.json({
      success: true,
      message: "Team performance evaluations retrieved successfully",
      data: { items, periods, periodLabel, page, limit, total },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { getTeamEvaluations, currentPeriod };

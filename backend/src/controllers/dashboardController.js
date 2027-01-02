const models = require("../models");
const { endOfDay, parseDateRange } = require("../utils/dateFilters");

// Dashboard queries are composed according to the caller's persisted role and employee scope.
const ORGANIZATION_ROLES = new Set(["System Admin", "HR Manager", "HR Officer", "CEO"]);
const ROLE_PRIORITY = [
    "System Admin",
    "HR Manager",
    "HR Officer",
    "CEO",
    "Recruiter",
    "Department Manager",
    "Employee"
];

const countGroupedRows = (groups) =>
    groups.reduce((total, group) => total + group._count._all, 0);

const groupedCounts = (groups) =>
    Object.fromEntries(groups.map((group) => [group.status, group._count._all]));

const parseDashboardFilters = (query) => {
    const unknownFilter = Object.keys(query).find(
        (key) => !["from", "to", "departmentId"].includes(key)
    );
    if (unknownFilter) {
        return { error: `Unsupported filter: ${unknownFilter}` };
    }

    const parsedRange = parseDateRange(query);
    if (parsedRange.error) {
        return parsedRange;
    }

    let departmentId;
    if (query.departmentId !== undefined) {
        if (
            typeof query.departmentId !== "string"
            || !/^[1-9]\d*$/.test(query.departmentId)
            || !Number.isSafeInteger(Number(query.departmentId))
        ) {
            return { error: "departmentId must be a positive integer" };
        }
        departmentId = Number(query.departmentId);
    }

    return {
        filters: {
            ...parsedRange.range,
            ...(departmentId !== undefined && { departmentId })
        }
    };
};

function mapLeaveSummary(groups) {
    const byStatus = groupedCounts(groups);
    return {
        total: countGroupedRows(groups),
        pending: byStatus.PENDING || 0,
        approved: byStatus.APPROVED || 0,
        rejected: byStatus.REJECTED || 0
    };
}

function mapRecruitmentSummary(vacancyGroups, applicationGroups) {
    const vacanciesByStatus = groupedCounts(vacancyGroups);
    const applicantsByStatus = groupedCounts(applicationGroups);
    return {
        vacancies: {
            total: countGroupedRows(vacancyGroups),
            open: vacanciesByStatus.Open || 0,
            closed: vacanciesByStatus.Closed || 0,
            draft: vacanciesByStatus.Draft || 0,
            byStatus: vacanciesByStatus
        },
        applicants: {
            total: countGroupedRows(applicationGroups),
            countingMethod: "JobApplication records",
            byStatus: applicantsByStatus
        }
    };
}

async function getDashboardRole(userId) {
    const assignments = await models.userRole.list({
        where: { userId },
        select: { role: { select: { roleName: true } } }
    });
    const assignedRoles = new Set(assignments.map(({ role }) => role.roleName));
    return ROLE_PRIORITY.find((roleName) => assignedRoles.has(roleName)) ?? null;
}

async function getOrganizationSummary(filters) {
    const { from, to, departmentId } = filters;
    const employeeWhere = departmentId === undefined ? {} : { departmentId };
    const leaveWhere = {
        ...((from || to) && {
            ...(to && { startDate: { lte: endOfDay(to) } }),
            ...(from && { endDate: { gte: from } })
        }),
        ...(departmentId !== undefined && {
            employee: { is: { departmentId } }
        })
    };
    const vacancyWhere = {
        ...(departmentId !== undefined && { departmentId }),
        ...((from || to) && {
            publishedAt: {
                ...(from && { gte: from }),
                ...(to && { lte: endOfDay(to) })
            }
        })
    };
    const applicationWhere = {
        ...(departmentId !== undefined && {
            vacancy: { is: { departmentId } }
        }),
        ...((from || to) && {
            applicationDate: {
                ...(from && { gte: from }),
                ...(to && { lte: endOfDay(to) })
            }
        })
    };
    const today = new Date();
    const todayStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const todayEnd = endOfDay(todayStart);
    const attendanceWhere = {
        date: { gte: todayStart, lte: todayEnd },
        ...(departmentId !== undefined && {
            employee: { is: { departmentId } }
        })
    };

    const [
        totalEmployees,
        employeeStatusGroups,
        departments,
        vacancyGroups,
        applicationGroups,
        leaveGroups,
        attendanceGroups
    ] = await Promise.all([
        models.employee.count({ where: employeeWhere }),
        models.employee.group({
            by: ["isActive"],
            where: employeeWhere,
            _count: { _all: true }
        }),
        models.department.list({
            where: departmentId === undefined ? {} : { departmentId },
            orderBy: { name: "asc" },
            select: {
                departmentId: true,
                name: true,
                _count: { select: { employees: true } }
            }
        }),
        models.jobVacancy.group({
            by: ["status"],
            where: vacancyWhere,
            _count: { _all: true }
        }),
        models.jobApplication.group({
            by: ["status"],
            where: applicationWhere,
            _count: { _all: true }
        }),
        models.leaveRequest.group({
            by: ["status"],
            where: leaveWhere,
            _count: { _all: true }
        }),
        models.attendance.group({
            by: ["status"],
            where: attendanceWhere,
            _count: { _all: true }
        })
    ]);

    const employeesByStatus = Object.fromEntries(
        employeeStatusGroups.map((group) => [String(group.isActive), group._count._all])
    );
    const attendanceByStatus = groupedCounts(attendanceGroups);

    return {
        kind: "organization",
        filters: {
            ...(from && { from: from.toISOString().slice(0, 10) }),
            ...(to && { to: to.toISOString().slice(0, 10) }),
            ...(departmentId !== undefined && { departmentId }),
            limitations: [
                "Headcount is not filtered by date because employee hire dates are stored in employment records."
            ]
        },
        headcount: {
            totalEmployees,
            activeEmployees: employeesByStatus.true || 0,
            inactiveEmployees: employeesByStatus.false || 0,
            byDepartment: departments.map((department) => ({
                departmentId: department.departmentId,
                name: department.name,
                totalEmployees: department._count.employees
            }))
        },
        leave: mapLeaveSummary(leaveGroups),
        recruitment: mapRecruitmentSummary(vacancyGroups, applicationGroups),
        attendance: {
            date: todayStart.toISOString().slice(0, 10),
            records: countGroupedRows(attendanceGroups),
            present: attendanceByStatus.PRESENT || 0,
            absent: attendanceByStatus.ABSENT || 0
        }
    };
}

async function getRecruitmentSummary(filters) {
    const { from, to } = filters;
    const vacancyWhere = {
        ...((from || to) && {
            publishedAt: {
                ...(from && { gte: from }),
                ...(to && { lte: endOfDay(to) })
            }
        })
    };
    const applicationWhere = {
        ...((from || to) && {
            applicationDate: {
                ...(from && { gte: from }),
                ...(to && { lte: endOfDay(to) })
            }
        })
    };
    const [vacancyGroups, applicationGroups] = await Promise.all([
        models.jobVacancy.group({
            by: ["status"],
            where: vacancyWhere,
            _count: { _all: true }
        }),
        models.jobApplication.group({
            by: ["status"],
            where: applicationWhere,
            _count: { _all: true }
        })
    ]);
    return {
        kind: "recruitment",
        recruitment: mapRecruitmentSummary(vacancyGroups, applicationGroups)
    };
}

async function getPersonalSummary(userId, filters) {
    const employee = await models.employee.findBy({
        where: { userId },
        select: {
            employeeId: true,
            fullName: true,
            department: { select: { name: true } },
            position: { select: { name: true } }
        }
    });
    if (!employee) {
        return {
            kind: "personal",
            employee: null,
            unavailableReason: "No employee profile is linked to this account."
        };
    }

    const now = new Date();
    const rangeStart = filters.from
        ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const rangeEnd = endOfDay(filters.to ?? now);
    const leaveWhere = {
        employeeId: employee.employeeId,
        startDate: { lte: rangeEnd },
        endDate: { gte: rangeStart }
    };
    const attendanceWhere = {
        employeeId: employee.employeeId,
        date: { gte: rangeStart, lte: rangeEnd }
    };
    const [leaveGroups, attendanceGroups, goalGroups, evaluationCount] = await Promise.all([
        models.leaveRequest.group({
            by: ["status"],
            where: leaveWhere,
            _count: { _all: true }
        }),
        models.attendance.group({
            by: ["status"],
            where: attendanceWhere,
            _count: { _all: true }
        }),
        models.performanceGoal.group({
            by: ["status"],
            where: { employeeId: employee.employeeId },
            _count: { _all: true }
        }),
        models.performanceEvaluation.count({
            where: { employeeId: employee.employeeId }
        })
    ]);
    const attendanceByStatus = groupedCounts(attendanceGroups);
    const goalsByStatus = groupedCounts(goalGroups);

    return {
        kind: "personal",
        employee: {
            employeeId: employee.employeeId,
            fullName: employee.fullName,
            department: employee.department?.name ?? null,
            position: employee.position?.name ?? null
        },
        leave: mapLeaveSummary(leaveGroups),
        attendance: {
            from: rangeStart.toISOString().slice(0, 10),
            to: rangeEnd.toISOString().slice(0, 10),
            records: countGroupedRows(attendanceGroups),
            present: attendanceByStatus.PRESENT || 0,
            absent: attendanceByStatus.ABSENT || 0
        },
        performance: {
            totalGoals: countGroupedRows(goalGroups),
            activeGoals: (goalsByStatus.NotStarted || 0) + (goalsByStatus.InProgress || 0),
            completedGoals: goalsByStatus.Completed || 0,
            evaluations: evaluationCount
        }
    };
}

const getDashboardSummary = async (req, res) => {
    const parsed = parseDashboardFilters(req.query);
    if (parsed.error) {
        return res.status(400).json({
            success: false,
            message: "Invalid dashboard filters",
            error: {
                code: "INVALID_FILTERS",
                details: parsed.error
            }
        });
    }

    try {
        const roleName = await getDashboardRole(req.auth.userId);
        if (!roleName) {
            return res.status(403).json({ error: "You are not authorized to view dashboard data." });
        }
        if (ORGANIZATION_ROLES.has(roleName)) {
            const data = await getOrganizationSummary(parsed.filters);
            return res.status(200).json({
                success: true,
                message: "Dashboard summary retrieved successfully",
                data
            });
        }
        if (roleName === "Recruiter") {
            if (parsed.filters.departmentId !== undefined) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid dashboard filters",
                    error: {
                        code: "INVALID_FILTERS",
                        details: "departmentId is not available for the recruiter dashboard."
                    }
                });
            }
            const data = await getRecruitmentSummary(parsed.filters);
            return res.status(200).json({
                success: true,
                message: "Dashboard summary retrieved successfully",
                data
            });
        }

        if (parsed.filters.departmentId !== undefined) {
            return res.status(400).json({
                success: false,
                message: "Invalid dashboard filters",
                error: {
                    code: "INVALID_FILTERS",
                    details: "departmentId is not available for personal dashboard data."
                }
            });
        }
        const data = await getPersonalSummary(req.auth.userId, parsed.filters);
        return res.status(200).json({
            success: true,
            message: "Dashboard summary retrieved successfully",
            data
        });
    } catch (error) {
        console.error("Get dashboard summary error:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve dashboard summary",
            error: {
                code: "INTERNAL_SERVER_ERROR"
            }
        });
    }
};

module.exports = {
    getDashboardSummary,
    parseDashboardFilters
};

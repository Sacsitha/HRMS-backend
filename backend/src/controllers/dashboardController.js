const prisma = require("../config/prisma");
const { endOfDay, parseDateRange } = require("../utils/dateFilters");

const unavailableMetric = (reason) => ({
    available: false,
    value: null,
    reason
});

const countGroupedRows = (groups) =>
    groups.reduce((total, group) => total + group._count._all, 0);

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

    const { from, to, departmentId } = parsed.filters;
    const leaveWhere = {
        ...((from || to) && {
            ...(to && { startDate: { lte: endOfDay(to) } }),
            ...(from && { endDate: { gte: from } })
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

    try {
        const [totalEmployees, vacancyGroups, applicationGroups, leaveGroups] =
            await Promise.all([
                prisma.employee.count(),
                prisma.jobVacancy.groupBy({
                    by: ["status"],
                    where: vacancyWhere,
                    _count: {
                        _all: true
                    }
                }),
                prisma.jobApplication.groupBy({
                    by: ["status"],
                    where: applicationWhere,
                    _count: {
                        _all: true
                    }
                }),
                prisma.leaveRequest.groupBy({
                    by: ["status"],
                    where: leaveWhere,
                    _count: {
                        _all: true
                    }
                })
            ]);

        const vacanciesByStatus = Object.fromEntries(
            vacancyGroups.map((group) => [group.status, group._count._all])
        );
        const applicantsByStatus = Object.fromEntries(
            applicationGroups.map((group) => [group.status, group._count._all])
        );
        const leaveRequestsByStatus = Object.fromEntries(
            leaveGroups.map((group) => [group.status, group._count._all])
        );

        return res.status(200).json({
            success: true,
            message: "Dashboard summary retrieved successfully",
            data: {
                filters: {
                    ...(from && { from: from.toISOString().slice(0, 10) }),
                    ...(to && { to: to.toISOString().slice(0, 10) }),
                    ...(departmentId !== undefined && { departmentId }),
                    limitations: [
                        "Employee headcount is unfiltered because Employee has no hire date or department relation.",
                        "Leave statistics are not department-filtered because LeaveRequest has no Employee relation."
                    ]
                },
                headcount: {
                    totalEmployees,
                    activeEmployees: unavailableMetric(
                        "The Employee model has no status field in the current database schema, so active employee counts cannot be calculated."
                    ),
                    inactiveEmployees: unavailableMetric(
                        "The Employee model has no status field in the current database schema, so inactive employee counts cannot be calculated."
                    ),
                    byDepartment: unavailableMetric(
                        "The Employee model has no department relation in the current database schema; Department is related to JobVacancy, not Employee."
                    )
                },
                leave: {
                    total: countGroupedRows(leaveGroups),
                    pending: leaveRequestsByStatus.PENDING || 0,
                    approved: leaveRequestsByStatus.APPROVED || 0,
                    rejected: leaveRequestsByStatus.REJECTED || 0
                },
                recruitment: {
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
                }
            }
        });
    } catch (error) {
        console.error("Get dashboard summary error:", error);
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
    getDashboardSummary
};

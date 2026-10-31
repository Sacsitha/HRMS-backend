const prisma = require("../config/prisma");

const unavailableMetric = (reason) => ({
    available: false,
    value: null,
    reason
});

const countGroupedRows = (groups) =>
    groups.reduce((total, group) => total + group._count._all, 0);

const getDashboardSummary = async (req, res) => {
    try {
        const [totalEmployees, vacancyGroups, applicationGroups, leaveGroups] =
            await Promise.all([
                prisma.employee.count(),
                prisma.jobVacancy.groupBy({
                    by: ["status"],
                    _count: {
                        _all: true
                    }
                }),
                prisma.jobApplication.groupBy({
                    by: ["status"],
                    _count: {
                        _all: true
                    }
                }),
                prisma.leaveRequest.groupBy({
                    by: ["status"],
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
                headcount: {
                    totalEmployees,
                    activeEmployees: unavailableMetric(
                        "Employee status is not stored in the current database schema."
                    ),
                    inactiveEmployees: unavailableMetric(
                        "Employee status is not stored in the current database schema."
                    ),
                    byDepartment: unavailableMetric(
                        "Employees are not linked to departments in the current database schema."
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

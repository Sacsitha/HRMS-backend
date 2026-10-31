const prisma = require("../config/prisma");

const reportStatuses = {
    vacancies: ["Draft", "Open", "Closed"],
    applications: [
        "Submitted",
        "Screening",
        "Shortlisted",
        "Interview",
        "Rejected",
        "Selected"
    ],
    leaveRequests: ["PENDING", "APPROVED", "REJECTED"]
};

const endOfDay = (date) => {
    const end = new Date(date);
    end.setUTCHours(23, 59, 59, 999);
    return end;
};

const parseDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
        ? date
        : null;
};

const parseFilters = (query, allowedFilters, statuses) => {
    const filters = {};
    const unknownFilter = Object.keys(query).find(
        (key) => !allowedFilters.includes(key)
    );
    if (unknownFilter) {
        return { error: `Unsupported filter: ${unknownFilter}` };
    }

    for (const key of ["from", "to"]) {
        if (query[key] !== undefined) {
            filters[key] = parseDate(query[key]);
            if (!filters[key]) {
                return { error: `${key} must be a valid YYYY-MM-DD date` };
            }
        }
    }

    if (filters.from && filters.to && filters.from > filters.to) {
        return { error: "from must be on or before to" };
    }

    if (query.status !== undefined) {
        if (typeof query.status !== "string" || !statuses.includes(query.status)) {
            return { error: "status is not valid for this report" };
        }
        filters.status = query.status;
    }

    if (query.departmentId !== undefined) {
        if (
            typeof query.departmentId !== "string"
            || !/^[1-9]\d*$/.test(query.departmentId)
            || !Number.isSafeInteger(Number(query.departmentId))
        ) {
            return { error: "departmentId must be a positive integer" };
        }
        filters.departmentId = Number(query.departmentId);
    }

    return { filters };
};

const makeReportHandler = ({
    model,
    reportName,
    responseKey,
    select,
    orderBy,
    allowedFilters,
    statuses,
    statusField,
    buildWhere
}) => async (req, res) => {
    const parsed = parseFilters(req.query, allowedFilters, statuses);
    if (parsed.error) {
        return res.status(400).json({
            success: false,
            message: "Invalid report filters",
            error: {
                code: "INVALID_FILTERS",
                details: parsed.error
            }
        });
    }

    try {
        const records = await prisma[model].findMany({
            where: buildWhere(parsed.filters),
            select,
            orderBy
        });
        const byStatus = statusField
            ? Object.fromEntries(statuses.map((status) => [status, 0]))
            : null;
        if (byStatus) {
            for (const record of records) {
                byStatus[record[statusField]] += 1;
            }
        }

        return res.status(200).json({
            success: true,
            message: `${reportName} report retrieved successfully`,
            data: {
                total: records.length,
                [responseKey]: records,
                ...(byStatus && { byStatus })
            }
        });
    } catch (error) {
        console.error(`Get ${reportName.toLowerCase()} report error:`, error);
        return res.status(500).json({
            success: false,
            message: `Failed to retrieve ${reportName.toLowerCase()} report`,
            error: {
                code: "INTERNAL_SERVER_ERROR"
            }
        });
    }
};

const getEmployeeReport = async (req, res) => {
    const parsed = parseFilters(req.query, [], []);
    if (parsed.error) {
        return res.status(400).json({
            success: false,
            message: "Invalid report filters",
            error: {
                code: "INVALID_FILTERS",
                details: parsed.error
            }
        });
    }

    try {
        const employees = await prisma.employee.findMany({
            select: {
                employeeId: true
            },
            orderBy: {
                employeeId: "asc"
            }
        });

        return res.status(200).json({
            success: true,
            message: "Employee report retrieved successfully",
            data: {
                total: employees.length,
                employees
            }
        });
    } catch (error) {
        console.error("Get employee report error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve employee report",
            error: {
                code: "INTERNAL_SERVER_ERROR"
            }
        });
    }
};

const getVacancyReport = makeReportHandler({
    model: "jobVacancy",
    reportName: "Vacancy",
    responseKey: "vacancies",
    select: {
        vacancyId: true,
        departmentId: true,
        positionId: true,
        jobTitle: true,
        status: true,
        publishedAt: true
    },
    orderBy: { vacancyId: "asc" },
    allowedFilters: ["from", "to", "status", "departmentId"],
    statuses: reportStatuses.vacancies,
    statusField: "status",
    buildWhere: ({ from, to, status, departmentId }) => ({
        ...(status && { status }),
        ...(departmentId && { departmentId }),
        ...((from || to) && {
            publishedAt: {
                ...(from && { gte: from }),
                ...(to && { lte: endOfDay(to) })
            }
        })
    })
});

const getApplicationReport = makeReportHandler({
    model: "jobApplication",
    reportName: "Job application",
    responseKey: "applications",
    select: {
        applicationId: true,
        candidateId: true,
        vacancyId: true,
        applicationDate: true,
        status: true
    },
    orderBy: { applicationId: "asc" },
    allowedFilters: ["from", "to", "status", "departmentId"],
    statuses: reportStatuses.applications,
    statusField: "status",
    buildWhere: ({ from, to, status, departmentId }) => ({
        ...(status && { status }),
        ...(departmentId && {
            vacancy: {
                is: { departmentId }
            }
        }),
        ...((from || to) && {
            applicationDate: {
                ...(from && { gte: from }),
                ...(to && { lte: endOfDay(to) })
            }
        })
    })
});

const getLeaveRequestReport = makeReportHandler({
    model: "leaveRequest",
    reportName: "Leave request",
    responseKey: "leaveRequests",
    select: {
        id: true,
        leaveTypeId: true,
        startDate: true,
        endDate: true,
        totalDays: true,
        status: true,
        createdAt: true
    },
    orderBy: { id: "asc" },
    allowedFilters: ["from", "to", "status"],
    statuses: reportStatuses.leaveRequests,
    statusField: "status",
    buildWhere: ({ from, to, status }) => ({
        ...(status && { status }),
        ...((from || to) && {
            ...(to && {
                startDate: {
                    lte: endOfDay(to)
                }
            }),
            ...(from && {
                endDate: { gte: from }
            })
        })
    })
});

module.exports = {
    getEmployeeReport,
    getVacancyReport,
    getApplicationReport,
    getLeaveRequestReport
};

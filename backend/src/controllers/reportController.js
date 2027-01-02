const models = require("../models");
const { endOfDay, parseDateRange } = require("../utils/dateFilters");

// Report filters are validated before query construction and remain constrained by the caller's role.
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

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

const parseFilters = (query, allowedFilters, statuses) => {
    const filters = {};
    const unknownFilter = Object.keys(query).find(
        (key) => !allowedFilters.includes(key)
    );
    if (unknownFilter) {
        return { error: `Unsupported filter: ${unknownFilter}` };
    }

    const parsedRange = parseDateRange(query);
    if (parsedRange.error) {
        return parsedRange;
    }
    Object.assign(filters, parsedRange.range);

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

    const page = query.page === undefined ? 1 : Number(query.page);
    const pageSize = query.pageSize === undefined
        ? DEFAULT_PAGE_SIZE
        : Number(query.pageSize);
    if (
        (query.page !== undefined
            && (typeof query.page !== "string" || !/^[1-9]\d*$/.test(query.page)))
        || (query.pageSize !== undefined
            && (typeof query.pageSize !== "string" || !/^[1-9]\d*$/.test(query.pageSize)))
        || !Number.isSafeInteger(page)
        || !Number.isSafeInteger(pageSize)
        || pageSize > MAX_PAGE_SIZE
        || !Number.isSafeInteger((page - 1) * pageSize)
    ) {
        return {
            error: `page must be a positive integer and pageSize must be between 1 and ${MAX_PAGE_SIZE}`
        };
    }

    return {
        filters,
        pagination: {
            page,
            pageSize,
            skip: (page - 1) * pageSize
        }
    };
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
        const where = buildWhere(parsed.filters);
        const [records, total, statusGroups] = await Promise.all([
            models[model].list({
                where,
                select,
                orderBy,
                skip: parsed.pagination.skip,
                take: parsed.pagination.pageSize
            }),
            models[model].count({ where }),
            statusField
                ? models[model].group({
                    by: [statusField],
                    where,
                    _count: { _all: true }
                })
                : Promise.resolve([])
        ]);
        const byStatus = statusField
            ? Object.fromEntries(statuses.map((status) => [
                status,
                statusGroups.find((group) => group[statusField] === status)?._count._all || 0
            ]))
            : null;

        return res.status(200).json({
            success: true,
            message: `${reportName} report retrieved successfully`,
            data: {
                total,
                [responseKey]: records,
                ...(byStatus && { byStatus }),
                pagination: {
                    page: parsed.pagination.page,
                    pageSize: parsed.pagination.pageSize,
                    totalPages: Math.ceil(total / parsed.pagination.pageSize)
                }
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
    const parsed = parseFilters(req.query, ["page", "pageSize"], []);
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
        const where = {};
        const [employees, total] = await Promise.all([
            models.employee.list({
                where,
                select: {
                    employeeId: true
                },
                orderBy: {
                    employeeId: "asc"
                },
                skip: parsed.pagination.skip,
                take: parsed.pagination.pageSize
            }),
            models.employee.count({ where })
        ]);

        return res.status(200).json({
            success: true,
            message: "Employee report retrieved successfully",
            data: {
                total,
                employees,
                pagination: {
                    page: parsed.pagination.page,
                    pageSize: parsed.pagination.pageSize,
                    totalPages: Math.ceil(total / parsed.pagination.pageSize)
                }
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
    allowedFilters: ["from", "to", "status", "departmentId", "page", "pageSize"],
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
    allowedFilters: ["from", "to", "status", "departmentId", "page", "pageSize"],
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
    allowedFilters: ["from", "to", "status", "page", "pageSize"],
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

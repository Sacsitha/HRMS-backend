const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");

const maxPrismaInt = 2147483647;
const maxDurationMinutes = 24 * 60;
const defaultDurationMinutes = 60;
const interviewResponse = {
    application: {
        select: {
            applicationId: true,
            applicationDate: true,
            status: true,
            candidate: {
                select: {
                    candidateId: true,
                    fullName: true,
                    email: true
                }
            },
            vacancy: {
                select: {
                    vacancyId: true,
                    jobTitle: true
                }
            }
        }
    },
    interviewer: {
        select: {
            employeeId: true,
            fullName: true,
            email: true
        }
    }
};
const scheduleFields = new Set([
    "applicationId",
    "interviewerEmployeeId",
    "interviewDate",
    "interviewType",
    "durationMinutes",
    "meetingLocation"
]);
const updateFields = new Set([
    "interviewerEmployeeId",
    "interviewDate",
    "interviewType",
    "durationMinutes",
    "meetingLocation",
    "interviewStatus"
]);
const interviewStatuses = new Set(["Scheduled", "Completed"]);

function sendError(res, status, code, message) {
    return res.status(status).json({
        success: false,
        error: { code, message }
    });
}

function handlePrismaError(res, error) {
    if (error.code === "P2025") {
        return sendError(res, 404, "NOT_FOUND", "Interview not found");
    }

    if (error.code === "P2003") {
        return sendError(res, 400, "INVALID_REFERENCE", "Referenced record does not exist");
    }

    if (error.code === "P2034") {
        return sendError(
            res,
            409,
            "INTERVIEW_CONFLICT",
            "The interviewer already has an overlapping scheduled interview"
        );
    }

    console.error("Interview database operation failed:", error);
    return sendError(res, 500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred");
}

function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseId(value) {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
        return null;
    }

    const id = Number(value);
    return Number.isSafeInteger(id) && id <= maxPrismaInt ? id : null;
}

function isValidId(value) {
    return Number.isSafeInteger(value) && value > 0 && value <= maxPrismaInt;
}

function parseInterviewDate(value) {
    if (typeof value !== "string") {
        return null;
    }
    const parts = value.match(
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))$/
    );
    if (!parts) {
        return null;
    }

    const [
        ,
        yearText,
        monthText,
        dayText,
        hourText,
        minuteText,
        secondText,
        offsetHourText,
        offsetMinuteText
    ] = parts;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = secondText === undefined ? 0 : Number(secondText);
    const offsetHour = offsetHourText === undefined ? 0 : Number(offsetHourText);
    const offsetMinute = offsetMinuteText === undefined ? 0 : Number(offsetMinuteText);
    const daysInMonth = [
        31,
        year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31
    ];

    if (month < 1 || month > 12 ||
        day < 1 || day > daysInMonth[month - 1] ||
        hour > 23 || minute > 59 || second > 59 ||
        offsetHour > 14 || offsetMinute > 59 ||
        (offsetHour === 14 && offsetMinute !== 0)) {
        return null;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function validateInterviewFields(body, allowedFields, isUpdate) {
    if (!isPlainObject(body)) {
        return { error: "Request body must be a JSON object" };
    }

    if (Object.keys(body).some((field) => !allowedFields.has(field))) {
        return { error: "Request contains an unsupported field" };
    }

    if (isUpdate && Object.keys(body).length === 0) {
        return { error: "Request body must contain at least one interview field" };
    }

    const data = {};

    if (body.interviewDate !== undefined) {
        const interviewDate = parseInterviewDate(body.interviewDate);
        if (!interviewDate) {
            return { error: "interviewDate must be a valid ISO date-time with a timezone" };
        }
        data.interviewDate = interviewDate;
    } else if (!isUpdate) {
        return { error: "interviewDate is required" };
    }

    if (body.interviewType !== undefined) {
        if (typeof body.interviewType !== "string" ||
            body.interviewType.trim().length === 0 ||
            body.interviewType.trim().length > 50) {
            return { error: "interviewType is required and must be at most 50 characters" };
        }
        data.interviewType = body.interviewType.trim();
    } else if (!isUpdate) {
        return { error: "interviewType is required" };
    }

    if (body.meetingLocation !== undefined) {
        if (typeof body.meetingLocation !== "string" ||
            body.meetingLocation.trim().length === 0 ||
            body.meetingLocation.trim().length > 500) {
            return { error: "meetingLocation is required and must be at most 500 characters" };
        }
        data.meetingLocation = body.meetingLocation.trim();
    } else if (!isUpdate) {
        return { error: "meetingLocation is required" };
    }

    if (body.interviewStatus !== undefined) {
        if (!interviewStatuses.has(body.interviewStatus)) {
            return { error: "interviewStatus must be Scheduled or Completed" };
        }
        data.interviewStatus = body.interviewStatus;
    }

    if (body.durationMinutes !== undefined) {
        if (!Number.isSafeInteger(body.durationMinutes) ||
            body.durationMinutes < 1 ||
            body.durationMinutes > maxDurationMinutes) {
            return { error: `durationMinutes must be an integer from 1 to ${maxDurationMinutes}` };
        }
        data.durationMinutes = body.durationMinutes;
    } else if (!isUpdate) {
        data.durationMinutes = defaultDurationMinutes;
    }

    if (body.interviewerEmployeeId !== undefined) {
        if (body.interviewerEmployeeId !== null && !isValidId(body.interviewerEmployeeId)) {
            return { error: "interviewerEmployeeId must be a positive 32-bit integer or null" };
        }
        data.interviewerEmployeeId = body.interviewerEmployeeId;
    }

    return { data };
}

function hasTimeConflict(interviews, interviewDate, durationMinutes) {
    const proposedStart = interviewDate.getTime();
    const proposedEnd = proposedStart + durationMinutes * 60 * 1000;

    return interviews.some((interview) => {
        const existingStart = interview.interviewDate.getTime();
        const existingEnd = existingStart + interview.durationMinutes * 60 * 1000;
        return existingStart < proposedEnd && existingEnd > proposedStart;
    });
}

async function findConflictingInterview(transaction, {
    interviewerEmployeeId,
    interviewDate,
    durationMinutes,
    excludedInterviewId
}) {
    if (interviewerEmployeeId === null || interviewerEmployeeId === undefined) {
        return false;
    }

    const proposedEnd = new Date(interviewDate.getTime() + durationMinutes * 60 * 1000);
    const earliestStart = new Date(interviewDate.getTime() - maxDurationMinutes * 60 * 1000);
    const interviews = await transaction.interview.findMany({
        where: {
            interviewerEmployeeId,
            interviewStatus: "Scheduled",
            interviewDate: {
                gte: earliestStart,
                lt: proposedEnd
            },
            ...(excludedInterviewId === undefined
                ? {}
                : { interviewId: { not: excludedInterviewId } })
        },
        select: {
            interviewDate: true,
            durationMinutes: true
        }
    });

    return hasTimeConflict(interviews, interviewDate, durationMinutes);
}

async function scheduleInterview(req, res) {
    const validation = validateInterviewFields(req.body, scheduleFields, false);
    if (validation.error) {
        return sendError(res, 400, "VALIDATION_ERROR", validation.error);
    }

    if (!isValidId(req.body.applicationId)) {
        return sendError(
            res,
            400,
            "VALIDATION_ERROR",
            "applicationId must be a positive 32-bit integer"
        );
    }

    if (validation.data.interviewDate <= new Date()) {
        return sendError(res, 400, "VALIDATION_ERROR", "interviewDate must be in the future");
    }

    try {
        const interview = await prisma.$transaction(async (transaction) => {
            const application = await transaction.jobApplication.findUnique({
                where: { applicationId: req.body.applicationId },
                select: { applicationId: true }
            });

            if (!application) {
                return { error: "APPLICATION_NOT_FOUND" };
            }

            const durationMinutes = validation.data.durationMinutes;
            const interviewerEmployeeId = validation.data.interviewerEmployeeId;
            const hasConflict = await findConflictingInterview(transaction, {
                interviewerEmployeeId,
                interviewDate: validation.data.interviewDate,
                durationMinutes
            });

            if (hasConflict) {
                return { error: "INTERVIEW_CONFLICT" };
            }

            return transaction.interview.create({
                data: {
                    applicationId: req.body.applicationId,
                    ...validation.data
                },
                include: interviewResponse
            });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

        if (interview.error === "APPLICATION_NOT_FOUND") {
            return sendError(res, 404, "APPLICATION_NOT_FOUND", "Job application not found");
        }

        if (interview.error === "INTERVIEW_CONFLICT") {
            return sendError(
                res,
                409,
                "INTERVIEW_CONFLICT",
                "The interviewer already has an overlapping scheduled interview"
            );
        }

        return res.status(201).json({ success: true, data: interview });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function updateInterview(req, res) {
    const interviewId = parseId(req.params.interviewId);
    if (!interviewId) {
        return sendError(
            res,
            400,
            "VALIDATION_ERROR",
            "interviewId must be a positive 32-bit integer"
        );
    }

    const validation = validateInterviewFields(req.body, updateFields, true);
    if (validation.error) {
        return sendError(res, 400, "VALIDATION_ERROR", validation.error);
    }

    try {
        const interview = await prisma.$transaction(async (transaction) => {
            const existing = await transaction.interview.findUnique({
                where: { interviewId }
            });

            if (!existing) {
                return { error: "NOT_FOUND" };
            }

            if (existing.interviewStatus === "Cancelled") {
                return { error: "INTERVIEW_CANCELLED" };
            }

            const nextStatus = validation.data.interviewStatus || existing.interviewStatus;
            const updatedValues = {
                interviewDate: validation.data.interviewDate || existing.interviewDate,
                durationMinutes: validation.data.durationMinutes === undefined
                    ? existing.durationMinutes
                    : validation.data.durationMinutes,
                interviewerEmployeeId: validation.data.interviewerEmployeeId === undefined
                    ? existing.interviewerEmployeeId
                    : validation.data.interviewerEmployeeId
            };
            const hasConflict = nextStatus === "Scheduled"
                ? await findConflictingInterview(transaction, {
                    ...updatedValues,
                    excludedInterviewId: interviewId
                })
                : false;

            if (hasConflict) {
                return { error: "INTERVIEW_CONFLICT" };
            }

            return transaction.interview.update({
                where: { interviewId },
                data: validation.data,
                include: interviewResponse
            });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

        if (interview.error === "NOT_FOUND") {
            return sendError(res, 404, "NOT_FOUND", "Interview not found");
        }

        if (interview.error === "INTERVIEW_CANCELLED") {
            return sendError(res, 409, "INTERVIEW_ALREADY_CANCELLED", "Cancelled interviews cannot be updated");
        }

        if (interview.error === "INTERVIEW_CONFLICT") {
            return sendError(
                res,
                409,
                "INTERVIEW_CONFLICT",
                "The interviewer already has an overlapping scheduled interview"
            );
        }

        return res.status(200).json({ success: true, data: interview });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

function parsePositiveInteger(value) {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed <= maxPrismaInt ? parsed : null;
}

async function listInterviews(req, res) {
    const page = req.query.page === undefined ? 1 : parsePositiveInteger(req.query.page);
    const limit = req.query.limit === undefined ? 50 : parsePositiveInteger(req.query.limit);
    const status = req.query.status;
    const vacancyId = req.query.vacancyId === undefined
        ? null
        : parsePositiveInteger(req.query.vacancyId);
    const from = req.query.from === undefined ? null : parseInterviewDate(req.query.from);
    const to = req.query.to === undefined ? null : parseInterviewDate(req.query.to);
    const skip = page && limit ? (page - 1) * limit : 0;

    if (!page || !limit || limit > 100 || !Number.isSafeInteger(skip) || skip > maxPrismaInt) {
        return sendError(res, 400, "VALIDATION_ERROR", "page and limit must be positive integers with a supported offset; limit cannot exceed 100");
    }
    if (status !== undefined && !["Scheduled", "Completed", "Cancelled"].includes(status)) {
        return sendError(res, 400, "VALIDATION_ERROR", "status must be Scheduled, Completed, or Cancelled");
    }
    if (req.query.vacancyId !== undefined && !vacancyId) {
        return sendError(res, 400, "VALIDATION_ERROR", "vacancyId must be a positive integer");
    }
    if ((req.query.from !== undefined && !from) || (req.query.to !== undefined && !to)) {
        return sendError(res, 400, "VALIDATION_ERROR", "from and to must be ISO date-times with a timezone");
    }
    if (from && to && from >= to) {
        return sendError(res, 400, "VALIDATION_ERROR", "from must be earlier than to");
    }

    const where = {
        ...(status ? { interviewStatus: status } : {}),
        ...(vacancyId ? { application: { vacancyId } } : {}),
        ...(from || to
            ? { interviewDate: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } }
            : {})
    };

    try {
        const [interviews, total, scheduled, completed, cancelled] = await Promise.all([
            prisma.interview.findMany({
                where,
                include: interviewResponse,
                orderBy: [{ interviewDate: "asc" }, { interviewId: "asc" }],
                skip,
                take: limit
            }),
            prisma.interview.count({ where }),
            prisma.interview.count({ where: { interviewStatus: "Scheduled" } }),
            prisma.interview.count({ where: { interviewStatus: "Completed" } }),
            prisma.interview.count({ where: { interviewStatus: "Cancelled" } })
        ]);

        return res.status(200).json({
            success: true,
            data: interviews,
            summary: {
                total: scheduled + completed + cancelled,
                upcoming: scheduled,
                completed,
                cancelled
            },
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function getInterviewOptions(req, res) {
    try {
        const [applications, interviewers] = await Promise.all([
            prisma.jobApplication.findMany({
                orderBy: [{ applicationDate: "desc" }, { applicationId: "desc" }],
                select: {
                    applicationId: true,
                    applicationDate: true,
                    status: true,
                    candidate: {
                        select: {
                            fullName: true,
                            email: true
                        }
                    },
                    vacancy: {
                        select: {
                            vacancyId: true,
                            jobTitle: true
                        }
                    }
                }
            }),
            prisma.employee.findMany({
                where: { isActive: true, fullName: { not: null } },
                orderBy: [{ fullName: "asc" }, { employeeId: "asc" }],
                select: {
                    employeeId: true,
                    fullName: true,
                    email: true
                }
            })
        ]);

        return res.status(200).json({
            success: true,
            data: { applications, interviewers }
        });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function cancelInterview(req, res) {
    const interviewId = parseId(req.params.interviewId);
    if (!interviewId) {
        return sendError(
            res,
            400,
            "VALIDATION_ERROR",
            "interviewId must be a positive 32-bit integer"
        );
    }

    try {
        const interview = await prisma.$transaction(async (transaction) => {
            const result = await transaction.interview.updateMany({
                where: {
                    interviewId,
                    interviewStatus: { not: "Cancelled" }
                },
                data: { interviewStatus: "Cancelled" }
            });

            if (result.count === 0) {
                const existing = await transaction.interview.findUnique({
                    where: { interviewId },
                    select: { interviewStatus: true }
                });
                return {
                    error: existing ? "INTERVIEW_ALREADY_CANCELLED" : "NOT_FOUND"
                };
            }

            return transaction.interview.findUnique({
                where: { interviewId },
                include: interviewResponse
            });
        });

        if (interview.error === "NOT_FOUND") {
            return sendError(res, 404, "NOT_FOUND", "Interview not found");
        }

        if (interview.error === "INTERVIEW_ALREADY_CANCELLED") {
            return sendError(
                res,
                409,
                "INTERVIEW_ALREADY_CANCELLED",
                "Interview has already been cancelled"
            );
        }

        return res.status(200).json({ success: true, data: interview });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

module.exports = {
    getInterviewOptions,
    listInterviews,
    scheduleInterview,
    updateInterview,
    cancelInterview
};

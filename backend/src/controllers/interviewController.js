const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");

const maxPrismaInt = 2147483647;
const maxDurationMinutes = 24 * 60;
const defaultDurationMinutes = 60;
const interviewStatuses = ["Scheduled", "Completed", "Cancelled"];
const interviewResponse = {
    application: {
        include: {
            candidate: true,
            vacancy: true
        }
    },
    interviewer: true
};
const scheduleFields = new Set([
    "applicationId",
    "interviewerEmployeeId",
    "interviewDate",
    "interviewType",
    "durationMinutes"
]);
const updateFields = new Set([
    "interviewerEmployeeId",
    "interviewDate",
    "interviewType",
    "durationMinutes",
    "interviewStatus",
    "feedback"
]);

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
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|([+-])(\d{2}):(\d{2}))$/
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
        ,
        ,
        ,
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
        if (interviewDate.getTime() <= Date.now()) {
            return { error: "interviewDate must be in the future" };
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

    if (body.interviewStatus !== undefined) {
        if (!isUpdate || !interviewStatuses.includes(body.interviewStatus)) {
            return { error: `interviewStatus must be one of: ${interviewStatuses.join(", ")}` };
        }
        data.interviewStatus = body.interviewStatus;
    }

    if (body.feedback !== undefined) {
        if (body.feedback !== null &&
            (typeof body.feedback !== "string" || body.feedback.trim().length > 10000)) {
            return { error: "feedback must be a string of at most 10000 characters or null" };
        }
        data.feedback = typeof body.feedback === "string" ? body.feedback.trim() || null : null;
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

    try {
        const interview = await prisma.$transaction(async (transaction) => {
            const application = await transaction.jobApplication.findUnique({
                where: { applicationId: req.body.applicationId },
                select: { applicationId: true, status: true }
            });

            if (!application) {
                return { error: "APPLICATION_NOT_FOUND" };
            }
            if (application.status === "Rejected") {
                return { error: "APPLICATION_REJECTED" };
            }
            if (application.status !== "Shortlisted" && application.status !== "Interview") {
                return { error: "APPLICATION_NOT_READY" };
            }

            if (application.status === "Shortlisted") {
                const updated = await transaction.jobApplication.updateMany({
                    where: {
                        applicationId: application.applicationId,
                        status: "Shortlisted"
                    },
                    data: { status: "Interview" }
                });
                if (updated.count !== 1) {
                    return { error: "APPLICATION_CHANGED" };
                }
            }

            const durationMinutes = validation.data.durationMinutes;
            const interviewerEmployeeId = validation.data.interviewerEmployeeId;
            if (interviewerEmployeeId !== undefined && interviewerEmployeeId !== null) {
                const interviewer = await transaction.employee.findUnique({
                    where: { employeeId: interviewerEmployeeId },
                    select: { employeeId: true }
                });
                if (!interviewer) {
                    return { error: "INTERVIEWER_NOT_FOUND" };
                }
            }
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
        if (interview.error === "APPLICATION_REJECTED") {
            return sendError(res, 409, "APPLICATION_REJECTED", "Interviews cannot be scheduled for rejected applications");
        }
        if (interview.error === "APPLICATION_NOT_READY") {
            return sendError(res, 409, "APPLICATION_NOT_READY", "Application must be shortlisted before scheduling an interview");
        }
        if (interview.error === "APPLICATION_CHANGED") {
            return sendError(res, 409, "CONCURRENT_MODIFICATION", "The application changed; retry the request");
        }
        if (interview.error === "INTERVIEWER_NOT_FOUND") {
            return sendError(res, 404, "INTERVIEWER_NOT_FOUND", "Interviewer employee not found");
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

            const requestedStatus = validation.data.interviewStatus;
            const schedulingFields = [
                "interviewDate",
                "durationMinutes",
                "interviewerEmployeeId",
                "interviewType"
            ];
            if (existing.interviewStatus === "Completed" &&
                schedulingFields.some((field) => Object.prototype.hasOwnProperty.call(validation.data, field))) {
                return { error: "INTERVIEW_TERMINAL" };
            }
            if (validation.data.interviewerEmployeeId !== undefined &&
                validation.data.interviewerEmployeeId !== null) {
                const interviewer = await transaction.employee.findUnique({
                    where: { employeeId: validation.data.interviewerEmployeeId },
                    select: { employeeId: true }
                });
                if (!interviewer) {
                    return { error: "INTERVIEWER_NOT_FOUND" };
                }
            }
            if (requestedStatus !== undefined &&
                requestedStatus !== existing.interviewStatus &&
                !(existing.interviewStatus === "Scheduled" &&
                    ["Completed", "Cancelled"].includes(requestedStatus))) {
                return { error: "INVALID_STATUS_TRANSITION" };
            }

            const updatedValues = {
                interviewDate: validation.data.interviewDate || existing.interviewDate,
                durationMinutes: validation.data.durationMinutes === undefined
                    ? existing.durationMinutes
                    : validation.data.durationMinutes,
                interviewerEmployeeId: validation.data.interviewerEmployeeId === undefined
                    ? existing.interviewerEmployeeId
                    : validation.data.interviewerEmployeeId
            };
            const changesSchedule = schedulingFields.some((field) =>
                Object.prototype.hasOwnProperty.call(validation.data, field)
            );
            const hasConflict = changesSchedule &&
                (requestedStatus === undefined || requestedStatus === "Scheduled") &&
                await findConflictingInterview(transaction, {
                    ...updatedValues,
                    excludedInterviewId: interviewId
                });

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
        if (interview.error === "INVALID_STATUS_TRANSITION") {
            return sendError(res, 409, "INVALID_STATUS_TRANSITION", "The requested interview status transition is not allowed");
        }
        if (interview.error === "INTERVIEW_TERMINAL") {
            return sendError(res, 409, "INTERVIEW_TERMINAL", "Completed interviews cannot be rescheduled");
        }
        if (interview.error === "INTERVIEWER_NOT_FOUND") {
            return sendError(res, 404, "INTERVIEWER_NOT_FOUND", "Interviewer employee not found");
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
            const existing = await transaction.interview.findUnique({
                where: { interviewId },
                select: { interviewStatus: true }
            });
            if (!existing) {
                return { error: "NOT_FOUND" };
            }

            if (existing.interviewStatus !== "Scheduled") {
                return {
                    error: existing.interviewStatus === "Cancelled"
                        ? "INTERVIEW_ALREADY_CANCELLED"
                        : "INVALID_STATUS_TRANSITION"
                };
            }

            const result = await transaction.interview.updateMany({
                where: { interviewId, interviewStatus: "Scheduled" },
                data: { interviewStatus: "Cancelled" }
            });
            if (result.count !== 1) {
                return { error: "CONCURRENT_MODIFICATION" };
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
        if (interview.error === "INVALID_STATUS_TRANSITION") {
            return sendError(res, 409, "INVALID_STATUS_TRANSITION", "Completed interviews cannot be cancelled");
        }
        if (interview.error === "CONCURRENT_MODIFICATION") {
            return sendError(res, 409, "CONCURRENT_MODIFICATION", "The interview changed; retry the request");
        }

        return res.status(200).json({ success: true, data: interview });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

function parsePagination(query) {
    const page = query.page === undefined ? 1 : Number(query.page);
    const pageSize = query.pageSize === undefined ? 50 : Number(query.pageSize);
    if (!Number.isSafeInteger(page) || page < 1 ||
        !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        return null;
    }
    return { page, pageSize };
}

async function getInterviews(req, res) {
    if (Object.keys(req.query).some((field) => !["page", "pageSize", "status"].includes(field))) {
        return sendError(res, 400, "VALIDATION_ERROR", "Request contains an unsupported query parameter");
    }

    const pagination = parsePagination(req.query);
    if (!pagination) {
        return sendError(res, 400, "VALIDATION_ERROR", "page must be positive and pageSize must be from 1 to 100");
    }

    const { page, pageSize } = pagination;
    const where = {};
    if (req.query.status !== undefined) {
        if (!interviewStatuses.includes(req.query.status)) {
            return sendError(res, 400, "VALIDATION_ERROR", "interview status is invalid");
        }
        where.interviewStatus = req.query.status;
    }

    try {
        const [interviews, total] = await prisma.$transaction([
            prisma.interview.findMany({
                where,
                include: interviewResponse,
                orderBy: { interviewDate: "asc" },
                skip: (page - 1) * pageSize,
                take: pageSize
            }),
            prisma.interview.count({ where })
        ]);
        return res.status(200).json({
            success: true,
            data: interviews,
            pagination: { page, pageSize, total }
        });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function getInterviewById(req, res) {
    const interviewId = parseId(req.params.interviewId);
    if (!interviewId) {
        return sendError(res, 400, "VALIDATION_ERROR", "interviewId must be a positive 32-bit integer");
    }

    try {
        const interview = await prisma.interview.findUnique({
            where: { interviewId },
            include: interviewResponse
        });
        if (!interview) {
            return sendError(res, 404, "NOT_FOUND", "Interview not found");
        }
        return res.status(200).json({ success: true, data: interview });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

module.exports = {
    getInterviews,
    getInterviewById,
    scheduleInterview,
    updateInterview,
    cancelInterview
};

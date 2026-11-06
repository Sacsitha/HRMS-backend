const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");

const applicationStatuses = [
    "Submitted",
    "Screening",
    "Shortlisted",
    "Interview",
    "Rejected",
    "Selected"
];
const allowedTransitions = {
    Submitted: ["Screening", "Rejected"],
    Screening: ["Shortlisted", "Rejected"],
    Shortlisted: ["Interview", "Rejected", "Selected"],
    Interview: ["Rejected", "Selected"],
    Rejected: [],
    Selected: []
};
const maxPrismaInt = 2147483647;
const allowedSubmissionFields = new Set([
    "fullName",
    "email",
    "phone",
    "vacancyId",
    "resumePath"
]);
const applicationListInclude = {
    candidate: {
        select: {
            candidateId: true,
            fullName: true,
            email: true,
            phone: true
        }
    },
    vacancy: true
};

function sendError(res, status, code, message) {
    return res.status(status).json({
        success: false,
        error: { code, message }
    });
}

function handlePrismaError(res, error) {
    if (error.code === "P2025") {
        return sendError(res, 404, "NOT_FOUND", "Application not found");
    }

    if (error.code === "P2003") {
        return sendError(res, 400, "INVALID_REFERENCE", "Referenced record does not exist");
    }

    if (error.code === "P2034") {
        return sendError(res, 409, "CONCURRENT_MODIFICATION", "The record changed; retry the request");
    }

    console.error("Candidate application database operation failed:", error);
    return sendError(res, 500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred");
}

function parseId(value) {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
        return null;
    }

    const id = Number(value);
    return Number.isSafeInteger(id) && id <= maxPrismaInt ? id : null;
}

function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateSubmission(body) {
    if (!isPlainObject(body)) {
        return "Request body must be a JSON object";
    }

    if (Object.keys(body).some((field) => !allowedSubmissionFields.has(field))) {
        return "Request contains an unsupported field";
    }

    if (typeof body.fullName !== "string" ||
        body.fullName.trim().length === 0 ||
        body.fullName.trim().length > 150) {
        return "fullName is required and must be at most 150 characters";
    }

    if (typeof body.email !== "string" ||
        body.email.trim().length > 150 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
        return "A valid email of at most 150 characters is required";
    }

    if (!Number.isSafeInteger(body.vacancyId) ||
        body.vacancyId <= 0 ||
        body.vacancyId > maxPrismaInt) {
        return "vacancyId must be a positive 32-bit integer";
    }

    if (body.phone !== undefined && body.phone !== null) {
        const phone = typeof body.phone === "string" ? body.phone.trim() : "";
        const digits = phone.replace(/\D/g, "");
        if (typeof body.phone !== "string" ||
            phone.length > 20 ||
            !/^[+\d\s().-]+$/.test(phone) ||
            digits.length < 5) {
            return "phone must contain 5 to 20 valid phone characters";
        }
    }

    if (body.resumePath !== undefined && body.resumePath !== null &&
        (typeof body.resumePath !== "string" ||
            !/^[A-Za-z0-9][A-Za-z0-9_-]{0,499}$/.test(body.resumePath.trim()))) {
        return "resumePath must be an opaque alphanumeric storage key";
    }

    return null;
}

async function submitApplication(req, res) {
    const validationError = validateSubmission(req.body);
    if (validationError) {
        return sendError(res, 400, "VALIDATION_ERROR", validationError);
    }

    const fullName = req.body.fullName.trim();
    const email = req.body.email.trim().toLowerCase();
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() || null : null;
    const resumePath = typeof req.body.resumePath === "string"
        ? req.body.resumePath.trim() || null
        : null;

    try {
        let result;
        for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
                result = await prisma.$transaction(async (transaction) => {
                    const vacancy = await transaction.jobVacancy.findUnique({
                        where: { vacancyId: req.body.vacancyId },
                        select: { vacancyId: true, status: true }
                    });

                    if (!vacancy || vacancy.status !== "Open") {
                        return { acceptingApplications: false };
                    }

                    const candidates = await transaction.candidate.findMany({
                        where: { email: { equals: email, mode: "insensitive" } },
                        select: { candidateId: true }
                    });

                    let candidate;
                    if (candidates.length > 0) {
                        candidate = candidates[0];
                        const existingApplication = await transaction.jobApplication.findFirst({
                            where: {
                                candidateId: { in: candidates.map((item) => item.candidateId) },
                                vacancyId: vacancy.vacancyId
                            },
                            select: { applicationId: true }
                        });
                        if (existingApplication) {
                            return { acceptingApplications: true };
                        }
                    } else {
                        candidate = await transaction.candidate.create({
                            data: { fullName, email, phone },
                            select: { candidateId: true }
                        });
                    }

                    await transaction.jobApplication.create({
                        data: {
                            candidateId: candidate.candidateId,
                            vacancyId: vacancy.vacancyId,
                            resumePath
                        }
                    });
                    return { acceptingApplications: true };
                }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
                break;
            } catch (error) {
                if ((error.code !== "P2034" && error.code !== "P2002") || attempt === 2) {
                    throw error;
                }
            }
        }

        if (!result.acceptingApplications) {
            return sendError(
                res,
                404,
                "VACANCY_NOT_FOUND",
                "Vacancy not found or not accepting applications"
            );
        }

        return res.status(201).json({
            success: true,
            message: "Application received"
        });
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

async function getApplications(req, res) {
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
        if (!applicationStatuses.includes(req.query.status)) {
            return sendError(res, 400, "VALIDATION_ERROR", "status is not a valid application status");
        }
        where.status = req.query.status;
    }

    try {
        const [applications, total] = await prisma.$transaction([
            prisma.jobApplication.findMany({
                where,
                include: applicationListInclude,
                orderBy: { applicationDate: "desc" },
                skip: (page - 1) * pageSize,
                take: pageSize
            }),
            prisma.jobApplication.count({ where })
        ]);
        return res.status(200).json({
            success: true,
            data: applications,
            pagination: { page, pageSize, total }
        });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function getApplicationById(req, res) {
    const applicationId = parseId(req.params.applicationId);
    if (!applicationId) {
        return sendError(res, 400, "VALIDATION_ERROR", "applicationId must be a positive 32-bit integer");
    }

    try {
        const application = await prisma.jobApplication.findUnique({
            where: { applicationId },
            include: applicationListInclude
        });
        if (!application) {
            return sendError(res, 404, "NOT_FOUND", "Application not found");
        }
        return res.status(200).json({ success: true, data: application });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function updateApplicationStatus(req, res) {
    const applicationId = parseId(req.params.applicationId);
    if (!applicationId) {
        return sendError(res, 400, "VALIDATION_ERROR", "applicationId must be a positive 32-bit integer");
    }

    if (!isPlainObject(req.body) ||
        Object.keys(req.body).length !== 1 ||
        typeof req.body.status !== "string" ||
        !applicationStatuses.includes(req.body.status)) {
        return sendError(
            res,
            400,
            "VALIDATION_ERROR",
            `Request body must contain one valid status: ${applicationStatuses.join(", ")}`
        );
    }

    try {
        const result = await prisma.$transaction(async (transaction) => {
            const current = await transaction.jobApplication.findUnique({
                where: { applicationId },
                select: { status: true }
            });
            if (!current) {
                return { error: "NOT_FOUND" };
            }
            if (current.status !== req.body.status &&
                !allowedTransitions[current.status].includes(req.body.status)) {
                return { error: "INVALID_TRANSITION" };
            }

            if (["Rejected", "Selected"].includes(req.body.status)) {
                const scheduledInterviews = await transaction.interview.count({
                    where: {
                        applicationId,
                        interviewStatus: "Scheduled"
                    }
                });
                if (scheduledInterviews > 0) {
                    return { error: "SCHEDULED_INTERVIEW_EXISTS" };
                }
            }

            const updated = await transaction.jobApplication.updateMany({
                where: { applicationId, status: current.status },
                data: { status: req.body.status }
            });
            if (updated.count !== 1) {
                return { error: "CONCURRENT_MODIFICATION" };
            }

            return transaction.jobApplication.findUnique({
                where: { applicationId },
                include: applicationListInclude
            });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

        if (result.error === "NOT_FOUND") {
            return sendError(res, 404, "NOT_FOUND", "Application not found");
        }
        if (result.error === "INVALID_TRANSITION") {
            return sendError(res, 409, "INVALID_STATUS_TRANSITION", "The requested application status transition is not allowed");
        }
        if (result.error === "SCHEDULED_INTERVIEW_EXISTS") {
            return sendError(
                res,
                409,
                "SCHEDULED_INTERVIEW_EXISTS",
                "Cancel or complete scheduled interviews before changing the application to a terminal status"
            );
        }
        if (result.error === "CONCURRENT_MODIFICATION") {
            return sendError(res, 409, "CONCURRENT_MODIFICATION", "The application changed; retry the request");
        }

        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

module.exports = {
    submitApplication,
    getApplications,
    getApplicationById,
    updateApplicationStatus
};

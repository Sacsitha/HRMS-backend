const prisma = require("../config/prisma");

const applicationStatuses = [
    "Submitted",
    "Screening",
    "Shortlisted",
    "Interview",
    "Rejected",
    "Selected"
];
const maxPrismaInt = 2147483647;
const allowedSubmissionFields = new Set([
    "fullName",
    "email",
    "phone",
    "vacancyId",
    "resumePath"
]);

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

    if (body.phone !== undefined && body.phone !== null &&
        (typeof body.phone !== "string" || body.phone.trim().length > 20)) {
        return "phone must be a string of at most 20 characters or null";
    }

    if (body.resumePath !== undefined && body.resumePath !== null &&
        (typeof body.resumePath !== "string" || body.resumePath.trim().length > 500)) {
        return "resumePath must be a string of at most 500 characters or null";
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
        const application = await prisma.$transaction(async (transaction) => {
            const vacancy = await transaction.jobVacancy.findUnique({
                where: { vacancyId: req.body.vacancyId },
                select: { vacancyId: true, status: true }
            });

            if (!vacancy) {
                return { error: "VACANCY_NOT_FOUND" };
            }

            if (vacancy.status !== "Open") {
                return { error: "VACANCY_NOT_OPEN" };
            }

            let candidate = await transaction.candidate.findFirst({
                where: { email: { equals: email, mode: "insensitive" } }
            });

            if (!candidate) {
                candidate = await transaction.candidate.create({
                    data: { fullName, email, phone }
                });
            }

            return transaction.jobApplication.create({
                data: {
                    candidateId: candidate.candidateId,
                    vacancyId: vacancy.vacancyId,
                    resumePath
                },
                include: {
                    candidate: true,
                    vacancy: true
                }
            });
        });

        if (application.error === "VACANCY_NOT_FOUND") {
            return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
        }

        if (application.error === "VACANCY_NOT_OPEN") {
            return sendError(res, 409, "VACANCY_NOT_OPEN", "Applications are only accepted for open vacancies");
        }

        return res.status(201).json({ success: true, data: application });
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
        const application = await prisma.jobApplication.update({
            where: { applicationId },
            data: { status: req.body.status },
            include: {
                candidate: true,
                vacancy: true
            }
        });

        return res.status(200).json({ success: true, data: application });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

module.exports = {
    submitApplication,
    updateApplicationStatus
};

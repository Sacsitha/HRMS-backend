const prisma = require("../config/prisma");

const vacancyStatuses = ["Draft", "Open", "Closed"];
const maxPrismaInt = 2147483647;
const allowedStatusTransitions = {
    Draft: ["Open", "Closed"],
    Open: ["Closed"],
    Closed: []
};
const allowedFields = new Set([
    "departmentId",
    "positionId",
    "jobTitle",
    "jobDescription",
    "requirements",
    "status"
]);

function sendError(res, status, code, message) {
    return res.status(status).json({
        success: false,
        error: { code, message }
    });
}

function handlePrismaError(res, error) {
    if (error.code === "P2025") {
        return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
    }

    if (error.code === "P2003") {
        return sendError(res, 400, "INVALID_REFERENCE", "Referenced department or position does not exist");
    }

    if (error.code === "P2002") {
        return sendError(res, 409, "CONFLICT", "The request conflicts with an existing record");
    }

    console.error("Vacancy database operation failed:", error);
    return sendError(res, 500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred");
}

function parseVacancyId(value) {
    if (!/^[1-9]\d*$/.test(value)) {
        return null;
    }

    const id = Number(value);
    return Number.isSafeInteger(id) && id <= maxPrismaInt ? id : null;
}

function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateBody(body, { partial = false } = {}) {
    if (!isPlainObject(body)) {
        return "Request body must be a JSON object";
    }

    const fields = Object.keys(body);
    if (fields.some((field) => !allowedFields.has(field))) {
        return "Request contains an unsupported field";
    }

    if (partial && fields.length === 0) {
        return "Request body must contain at least one field";
    }

    if (!partial && (!("departmentId" in body) || !("jobTitle" in body))) {
        return "departmentId and jobTitle are required";
    }

    if ("departmentId" in body &&
        (!Number.isSafeInteger(body.departmentId) || body.departmentId <= 0 ||
            body.departmentId > maxPrismaInt)) {
        return "departmentId must be a positive 32-bit integer";
    }

    if ("positionId" in body && body.positionId !== null &&
        (!Number.isSafeInteger(body.positionId) || body.positionId <= 0 ||
            body.positionId > maxPrismaInt)) {
        return "positionId must be a positive 32-bit integer or null";
    }

    if ("jobTitle" in body &&
        (typeof body.jobTitle !== "string" ||
            body.jobTitle.trim().length === 0 ||
            body.jobTitle.trim().length > 150)) {
        return "jobTitle must be a non-empty string of at most 150 characters";
    }

    for (const field of ["jobDescription", "requirements"]) {
        if (field in body && body[field] !== null && typeof body[field] !== "string") {
            return `${field} must be a string or null`;
        }
    }

    if ("status" in body && !vacancyStatuses.includes(body.status)) {
        return `status must be one of: ${vacancyStatuses.join(", ")}`;
    }

    return null;
}

async function validateReferences(data) {
    if ("departmentId" in data) {
        const department = await prisma.department.findUnique({
            where: { departmentId: data.departmentId },
            select: { departmentId: true }
        });

        if (!department) {
            return "departmentId does not reference an existing department";
        }
    }

    if ("positionId" in data && data.positionId !== null) {
        const position = await prisma.jobPosition.findUnique({
            where: { positionId: data.positionId },
            select: { positionId: true }
        });

        if (!position) {
            return "positionId does not reference an existing job position";
        }
    }

    return null;
}

function sendBadRequest(res, message) {
    return sendError(res, 400, "VALIDATION_ERROR", message);
}

function validateStatusTransition(currentStatus, nextStatus) {
    if (currentStatus === nextStatus) {
        return null;
    }

    if (!allowedStatusTransitions[currentStatus].includes(nextStatus)) {
        return `Cannot change vacancy status from ${currentStatus} to ${nextStatus}`;
    }

    return null;
}

async function createVacancy(req, res) {
    try {
        const validationError = validateBody(req.body);
        if (validationError) {
            return sendBadRequest(res, validationError);
        }

        const data = {
            ...req.body,
            jobTitle: req.body.jobTitle.trim()
        };
        if (data.status && data.status !== "Draft") {
            return sendError(
                res,
                409,
                "INVALID_STATUS_TRANSITION",
                "New vacancies must be created as Draft; publish them after creation"
            );
        }

        const referenceError = await validateReferences(data);
        if (referenceError) {
            return sendError(res, 400, "INVALID_REFERENCE", referenceError);
        }

        if (data.status === "Open") {
            data.publishedAt = new Date();
        }

        const vacancy = await prisma.jobVacancy.create({ data });
        return res.status(201).json({ success: true, data: vacancy });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function getVacancies(req, res) {
    try {
        const vacancies = await prisma.jobVacancy.findMany();
        return res.status(200).json({ success: true, data: vacancies });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function getVacancyById(req, res) {
    const vacancyId = parseVacancyId(req.params.vacancyId);
    if (!vacancyId) {
        return sendBadRequest(res, "vacancyId must be a positive 32-bit integer");
    }

    try {
        const vacancy = await prisma.jobVacancy.findUnique({
            where: { vacancyId }
        });

        if (!vacancy) {
            return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
        }

        return res.status(200).json({ success: true, data: vacancy });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function updateVacancy(req, res) {
    const vacancyId = parseVacancyId(req.params.vacancyId);
    if (!vacancyId) {
        return sendBadRequest(res, "vacancyId must be a positive 32-bit integer");
    }

    const validationError = validateBody(req.body, { partial: true });
    if (validationError) {
        return sendBadRequest(res, validationError);
    }

    try {
        const data = { ...req.body };
        if ("jobTitle" in data) {
            data.jobTitle = data.jobTitle.trim();
        }

        const current = await prisma.jobVacancy.findUnique({
            where: { vacancyId },
            select: { vacancyId: true, status: true, publishedAt: true }
        });
        if (!current) {
            return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
        }

        if (data.status) {
            const transitionError = validateStatusTransition(current.status, data.status);
            if (transitionError) {
                return sendError(res, 409, "INVALID_STATUS_TRANSITION", transitionError);
            }
        }

        const referenceError = await validateReferences(data);
        if (referenceError) {
            return sendError(res, 400, "INVALID_REFERENCE", referenceError);
        }

        if (data.status === "Open" && !current.publishedAt) {
            data.publishedAt = new Date();
        }

        const vacancy = await prisma.jobVacancy.update({
            where: { vacancyId },
            data
        });
        return res.status(200).json({ success: true, data: vacancy });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function publishVacancy(req, res) {
    const vacancyId = parseVacancyId(req.params.vacancyId);
    if (!vacancyId) {
        return sendBadRequest(res, "vacancyId must be a positive 32-bit integer");
    }

    try {
        const current = await prisma.jobVacancy.findUnique({
            where: { vacancyId },
            select: { vacancyId: true, status: true, publishedAt: true }
        });
        if (!current) {
            return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
        }

        const transitionError = validateStatusTransition(current.status, "Open");
        if (transitionError) {
            return sendError(res, 409, "INVALID_STATUS_TRANSITION", transitionError);
        }

        const vacancy = await prisma.jobVacancy.update({
            where: { vacancyId },
            data: {
                status: "Open",
                publishedAt: current.publishedAt || new Date()
            }
        });
        return res.status(200).json({ success: true, data: vacancy });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function closeVacancy(req, res) {
    const vacancyId = parseVacancyId(req.params.vacancyId);
    if (!vacancyId) {
        return sendBadRequest(res, "vacancyId must be a positive 32-bit integer");
    }

    try {
        const current = await prisma.jobVacancy.findUnique({
            where: { vacancyId },
            select: { vacancyId: true, status: true }
        });
        if (!current) {
            return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
        }

        const transitionError = validateStatusTransition(current.status, "Closed");
        if (transitionError) {
            return sendError(res, 409, "INVALID_STATUS_TRANSITION", transitionError);
        }

        const vacancy = await prisma.jobVacancy.update({
            where: { vacancyId },
            data: { status: "Closed" }
        });
        return res.status(200).json({ success: true, data: vacancy });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

module.exports = {
    createVacancy,
    getVacancies,
    getVacancyById,
    updateVacancy,
    publishVacancy,
    closeVacancy
};

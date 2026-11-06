const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");
const { getRecruitmentPrincipal } = require("../middleware/recruitmentAuthorization");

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
    if (error.code === "P2034") {
        return sendError(res, 409, "CONCURRENT_MODIFICATION", "The record changed; retry the request");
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
        if (field in body && body[field] !== null &&
            (typeof body[field] !== "string" || body[field].length > 20000)) {
            return `${field} must be a string of at most 20000 characters or null`;
        }
    }

    if ("status" in body && !vacancyStatuses.includes(body.status)) {
        return `status must be one of: ${vacancyStatuses.join(", ")}`;
    }

    return null;
}

async function validateReferences(data, client = prisma) {
    if ("departmentId" in data) {
        const department = await client.department.findUnique({
            where: { departmentId: data.departmentId },
            select: { departmentId: true }
        });

        if (!department) {
            return "departmentId does not reference an existing department";
        }
    }

    if ("positionId" in data && data.positionId !== null) {
        const position = await client.jobPosition.findUnique({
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

        const vacancy = await prisma.jobVacancy.create({ data });
        return res.status(201).json({ success: true, data: vacancy });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function getVacancies(req, res) {
    if (Object.keys(req.query).some((field) => !["page", "pageSize", "status"].includes(field))) {
        return sendBadRequest(res, "Request contains an unsupported query parameter");
    }

    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    const pageSize = req.query.pageSize === undefined ? 50 : Number(req.query.pageSize);
    const isRecruitmentUser = getRecruitmentPrincipal(req) === true;
    const requestedStatus = req.query.status;

    if (!Number.isSafeInteger(page) || page < 1 ||
        !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        return sendBadRequest(res, "page must be positive and pageSize must be from 1 to 100");
    }

    if (requestedStatus !== undefined &&
        (!isRecruitmentUser || !vacancyStatuses.includes(requestedStatus))) {
        return sendBadRequest(res, "status filtering is available to recruitment users only");
    }

    try {
        const where = isRecruitmentUser
            ? (requestedStatus ? { status: requestedStatus } : {})
            : { status: "Open" };
        const [vacancies, total] = await prisma.$transaction([
            prisma.jobVacancy.findMany({
                where,
                orderBy: { vacancyId: "desc" },
                skip: (page - 1) * pageSize,
                take: pageSize
            }),
            prisma.jobVacancy.count({ where })
        ]);
        return res.status(200).json({
            success: true,
            data: vacancies,
            pagination: { page, pageSize, total }
        });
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

        if (getRecruitmentPrincipal(req) !== true && vacancy.status !== "Open") {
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

        const vacancy = await prisma.$transaction(async (transaction) => {
            const current = await transaction.jobVacancy.findUnique({
                where: { vacancyId },
                select: { vacancyId: true, status: true, publishedAt: true }
            });
            if (!current) {
                return { error: "NOT_FOUND" };
            }

            const referenceError = await validateReferences(data, transaction);
            if (referenceError) {
                return { error: "INVALID_REFERENCE", message: referenceError };
            }

            if (data.status) {
                const transitionError = validateStatusTransition(current.status, data.status);
                if (transitionError) {
                    return { error: "INVALID_STATUS_TRANSITION", message: transitionError };
                }
            }

            const updateData = { ...data };
            if (updateData.status === "Open" && !current.publishedAt) {
                updateData.publishedAt = new Date();
            }
            return transaction.jobVacancy.update({
                where: { vacancyId },
                data: updateData
            });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

        if (vacancy.error === "NOT_FOUND") {
            return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
        }
        if (vacancy.error === "INVALID_REFERENCE") {
            return sendError(res, 400, "INVALID_REFERENCE", vacancy.message);
        }
        if (vacancy.error === "INVALID_STATUS_TRANSITION") {
            return sendError(res, 409, "INVALID_STATUS_TRANSITION", vacancy.message);
        }

        return res.status(200).json({ success: true, data: vacancy });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

async function changeVacancyStatus(req, res, nextStatus) {
    const vacancyId = parseVacancyId(req.params.vacancyId);
    if (!vacancyId) {
        return sendBadRequest(res, "vacancyId must be a positive 32-bit integer");
    }

    try {
        const result = await prisma.$transaction(async (transaction) => {
            const current = await transaction.jobVacancy.findUnique({
                where: { vacancyId },
                select: { vacancyId: true, status: true, publishedAt: true }
            });
            if (!current) {
                return { error: "NOT_FOUND" };
            }

            const transitionError = validateStatusTransition(current.status, nextStatus);
            if (transitionError) {
                return { error: "INVALID_STATUS_TRANSITION", message: transitionError };
            }

            const data = { status: nextStatus };
            if (nextStatus === "Open") {
                data.publishedAt = current.publishedAt || new Date();
            }
            return transaction.jobVacancy.update({
                where: { vacancyId },
                data
            });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

        if (result.error === "NOT_FOUND") {
            return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
        }
        if (result.error === "INVALID_STATUS_TRANSITION") {
            return sendError(res, 409, "INVALID_STATUS_TRANSITION", result.message);
        }

        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return handlePrismaError(res, error);
    }
}

function publishVacancy(req, res) {
    return changeVacancyStatus(req, res, "Open");
}

function closeVacancy(req, res) {
    return changeVacancyStatus(req, res, "Closed");
}

async function deleteVacancy(req, res) {
    const vacancyId = parseVacancyId(req.params.vacancyId);
    if (!vacancyId) {
        return sendBadRequest(res, "vacancyId must be a positive 32-bit integer");
    }

    try {
        const result = await prisma.$transaction(async (transaction) => {
            const vacancy = await transaction.jobVacancy.findUnique({
                where: { vacancyId },
                select: { vacancyId: true }
            });
            if (!vacancy) {
                return { error: "NOT_FOUND" };
            }

            const applications = await transaction.jobApplication.count({
                where: { vacancyId }
            });
            if (applications > 0) {
                return { error: "HAS_APPLICATIONS" };
            }

            await transaction.jobVacancy.delete({ where: { vacancyId } });
            return { deleted: true };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

        if (result.error === "NOT_FOUND") {
            return sendError(res, 404, "NOT_FOUND", "Vacancy not found");
        }
        if (result.error === "HAS_APPLICATIONS") {
            return sendError(
                res,
                409,
                "VACANCY_HAS_APPLICATIONS",
                "Vacancies with applications cannot be deleted; close the vacancy instead"
            );
        }

        return res.status(204).end();
    } catch (error) {
        if (error.code === "P2003") {
            return sendError(
                res,
                409,
                "VACANCY_HAS_APPLICATIONS",
                "Vacancies with applications cannot be deleted; close the vacancy instead"
            );
        }
        return handlePrismaError(res, error);
    }
}

module.exports = {
    createVacancy,
    getVacancies,
    getVacancyById,
    updateVacancy,
    publishVacancy,
    closeVacancy,
    deleteVacancy
};

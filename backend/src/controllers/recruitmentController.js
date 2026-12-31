const prisma = require("../config/prisma");

const vacancyStatuses = new Set(["Draft", "Open", "Closed"]);
const applicationStatuses = new Set([
    "Submitted",
    "Screening",
    "Shortlisted",
    "Interview",
    "Rejected",
    "Selected"
]);
const environmentTypes = new Set(["Full-time", "Part-time", "Contract", "Internship", "Temporary"]);
const workModes = new Set(["On-site", "Hybrid", "Remote"]);
const vacancySelect = {
    vacancyId: true,
    departmentId: true,
    positionId: true,
    jobTitle: true,
    jobDescription: true,
    requirements: true,
    numberOfVacancies: true,
    environmentType: true,
    workMode: true,
    location: true,
    experience: true,
    salaryRange: true,
    applicationDeadline: true,
    hiringManager: true,
    status: true,
    publishedAt: true,
    department: { select: { departmentId: true, name: true } },
    position: { select: { positionId: true, name: true } },
    _count: { select: { applications: true } }
};
const applicationSelect = {
    applicationId: true,
    applicationDate: true,
    status: true,
    candidate: {
        select: {
            candidateId: true,
            fullName: true,
            email: true,
            phone: true
        }
    },
    vacancy: {
        select: {
            vacancyId: true,
            jobTitle: true,
            department: { select: { name: true } }
        }
    }
};

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseId(value) {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
        return null;
    }
    const id = Number(value);
    return Number.isSafeInteger(id) && id <= 2147483647 ? id : null;
}

function normalizeOptionalString(body, field, maxLength, data) {
    if (!Object.hasOwn(body, field)) {
        return null;
    }
    const value = body[field];
    if (value !== null && typeof value !== "string") {
        return { error: `${field} must be a string.` };
    }
    const normalized = typeof value === "string" ? value.trim() : "";
    if (normalized.length > maxLength) {
        return { error: `${field} must be ${maxLength} characters or fewer.` };
    }
    data[field] = normalized || null;
    return null;
}

function parseDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
        ? null
        : date;
}

function validateVacancyBody(body, partial = false) {
    if (!isObject(body)) {
        return { error: "Request body must be a JSON object." };
    }
    const allowedFields = new Set([
        "jobTitle",
        "departmentId",
        "positionId",
        "jobDescription",
        "requirements",
        "numberOfVacancies",
        "environmentType",
        "workMode",
        "location",
        "experience",
        "salaryRange",
        "applicationDeadline",
        "hiringManager",
        "status"
    ]);
    const unsupported = Object.keys(body).filter((field) => !allowedFields.has(field));
    if (unsupported.length || Object.keys(body).length === 0) {
        return {
            error: unsupported.length
                ? `Unsupported fields: ${unsupported.join(", ")}.`
                : "At least one field is required."
        };
    }
    if (!partial && (!Object.hasOwn(body, "jobTitle") || !Object.hasOwn(body, "departmentId"))) {
        return { error: "jobTitle and departmentId are required." };
    }

    const data = {};
    if (Object.hasOwn(body, "jobTitle")) {
        if (typeof body.jobTitle !== "string" || !body.jobTitle.trim() || body.jobTitle.trim().length > 150) {
            return { error: "jobTitle must be a non-empty string of 150 characters or fewer." };
        }
        data.jobTitle = body.jobTitle.trim();
    }
    if (Object.hasOwn(body, "departmentId")) {
        const departmentId = Number(body.departmentId);
        if (!Number.isSafeInteger(departmentId) || departmentId < 1 || departmentId > 2147483647) {
            return { error: "departmentId must be a positive integer." };
        }
        data.departmentId = departmentId;
    }
    if (Object.hasOwn(body, "positionId")) {
        if (body.positionId === null || body.positionId === "") {
            data.positionId = null;
        } else {
            const positionId = Number(body.positionId);
            if (!Number.isSafeInteger(positionId) || positionId < 1 || positionId > 2147483647) {
                return { error: "positionId must be a positive integer or null." };
            }
            data.positionId = positionId;
        }
    }
    for (const [field, maxLength] of [
        ["jobDescription", 3000],
        ["requirements", 2000],
        ["location", 150],
        ["experience", 150],
        ["salaryRange", 100],
        ["hiringManager", 150]
    ]) {
        const error = normalizeOptionalString(body, field, maxLength, data);
        if (error) return error;
    }
    if (Object.hasOwn(body, "numberOfVacancies")) {
        const count = body.numberOfVacancies;
        if (!Number.isSafeInteger(count) || count < 1 || count > 100000) {
            return { error: "numberOfVacancies must be a positive integer." };
        }
        data.numberOfVacancies = count;
    }
    if (Object.hasOwn(body, "environmentType")) {
        if (body.environmentType !== null && !environmentTypes.has(body.environmentType)) {
            return { error: "environmentType is not valid." };
        }
        data.environmentType = body.environmentType;
    }
    if (Object.hasOwn(body, "workMode")) {
        if (body.workMode !== null && !workModes.has(body.workMode)) {
            return { error: "workMode is not valid." };
        }
        data.workMode = body.workMode;
    }
    if (Object.hasOwn(body, "applicationDeadline")) {
        if (body.applicationDeadline === null || body.applicationDeadline === "") {
            data.applicationDeadline = null;
        } else {
            const date = parseDate(body.applicationDeadline);
            if (!date) {
                return { error: "applicationDeadline must be a valid YYYY-MM-DD date or null." };
            }
            data.applicationDeadline = date;
        }
    }
    if (Object.hasOwn(body, "status")) {
        if (!vacancyStatuses.has(body.status)) {
            return { error: "status must be Draft, Open, or Closed." };
        }
        data.status = body.status;
    }
    return { value: data };
}

function validateApplicationBody(body) {
    if (!isObject(body)) {
        return { error: "Request body must be a JSON object." };
    }
    const allowedFields = new Set(["fullName", "email", "phone"]);
    const unsupported = Object.keys(body).filter((field) => !allowedFields.has(field));
    if (unsupported.length) {
        return { error: `Unsupported fields: ${unsupported.join(", ")}.` };
    }
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phone = body.phone === undefined || body.phone === null
        ? null
        : typeof body.phone === "string" ? body.phone.trim() : undefined;
    if (!fullName || fullName.length > 150) {
        return { error: "fullName is required and must be 150 characters or fewer." };
    }
    if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { error: "A valid email address of 150 characters or fewer is required." };
    }
    if (phone === undefined || (phone !== null && phone.length > 20)) {
        return { error: "phone must be a string of 20 characters or fewer." };
    }
    return { value: { fullName, email, phone } };
}

async function validateVacancyReferences(data, existing = {}) {
    const departmentId = data.departmentId ?? existing.departmentId;
    const positionId = Object.hasOwn(data, "positionId") ? data.positionId : existing.positionId;
    const department = await prisma.department.findUnique({
        where: { departmentId },
        select: { departmentId: true }
    });
    if (!department) {
        return { error: "Department not found.", status: 404 };
    }
    if (positionId !== null && positionId !== undefined) {
        const position = await prisma.jobPosition.findUnique({
            where: { positionId },
            select: { positionId: true, departmentId: true }
        });
        if (!position || position.departmentId !== departmentId) {
            return { error: "Position must belong to the selected department.", status: 400 };
        }
    }
    return { departmentId, positionId };
}

async function writeAudit(transaction, userId, action, entityType, entityId, details) {
    await transaction.securityAudit.create({
        data: { userId, action, entityType, entityId, details }
    });
}

function handleDatabaseError(res, action, error) {
    if (error && error.code === "P2003") {
        return res.status(409).json({ error: "The record is referenced by another record." });
    }
    if (error && error.code === "P2025") {
        return res.status(404).json({ error: "Record not found." });
    }
    console.error(`${action}:`, error && (error.code || error.name) || "Unknown error");
    return res.status(500).json({ error: "Unable to complete the recruitment request." });
}

async function listVacancies(req, res) {
    const unsupported = Object.keys(req.query).filter((key) => !["status", "departmentId"].includes(key));
    if (unsupported.length) {
        return res.status(400).json({ error: `Unsupported filters: ${unsupported.join(", ")}.` });
    }
    const where = {};
    if (req.query.status !== undefined) {
        if (typeof req.query.status !== "string" || !vacancyStatuses.has(req.query.status)) {
            return res.status(400).json({ error: "status must be Draft, Open, or Closed." });
        }
        where.status = req.query.status;
    }
    if (req.query.departmentId !== undefined) {
        const departmentId = parseId(req.query.departmentId);
        if (!departmentId) {
            return res.status(400).json({ error: "departmentId must be a positive integer." });
        }
        where.departmentId = departmentId;
    }
    try {
        const vacancies = await prisma.jobVacancy.findMany({
            where,
            select: vacancySelect,
            orderBy: [{ publishedAt: "desc" }, { vacancyId: "desc" }]
        });
        return res.status(200).json({ vacancies });
    } catch (error) {
        return handleDatabaseError(res, "Unable to list vacancies", error);
    }
}

async function getVacancy(req, res) {
    const vacancyId = parseId(req.params.vacancyId);
    if (!vacancyId) {
        return res.status(400).json({ error: "A valid vacancy ID is required." });
    }
    try {
        const vacancy = await prisma.jobVacancy.findUnique({
            where: { vacancyId },
            select: vacancySelect
        });
        if (!vacancy) {
            return res.status(404).json({ error: "Vacancy not found." });
        }
        return res.status(200).json({ vacancy });
    } catch (error) {
        return handleDatabaseError(res, "Unable to get vacancy", error);
    }
}

async function createVacancy(req, res) {
    const validation = validateVacancyBody(req.body);
    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }
    try {
        const references = await validateVacancyReferences(validation.value);
        if (references.error) {
            return res.status(references.status).json({ error: references.error });
        }
        const data = {
            ...validation.value,
            departmentId: references.departmentId,
            positionId: references.positionId ?? null,
            publishedAt: validation.value.status === "Open" ? new Date() : null
        };
        const vacancy = await prisma.$transaction(async (transaction) => {
            const created = await transaction.jobVacancy.create({
                data,
                select: vacancySelect
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "vacancy_created",
                "job_vacancy",
                created.vacancyId,
                { jobTitle: created.jobTitle, status: created.status }
            );
            return created;
        });
        return res.status(201).json({ vacancy });
    } catch (error) {
        return handleDatabaseError(res, "Unable to create vacancy", error);
    }
}

async function updateVacancy(req, res) {
    const vacancyId = parseId(req.params.vacancyId);
    const validation = validateVacancyBody(req.body, true);
    if (!vacancyId) {
        return res.status(400).json({ error: "A valid vacancy ID is required." });
    }
    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }
    try {
        const existing = await prisma.jobVacancy.findUnique({
            where: { vacancyId },
            select: { departmentId: true, positionId: true, publishedAt: true, status: true }
        });
        if (!existing) {
            return res.status(404).json({ error: "Vacancy not found." });
        }
        const references = await validateVacancyReferences(validation.value, existing);
        if (references.error) {
            return res.status(references.status).json({ error: references.error });
        }
        const data = { ...validation.value };
        if (Object.hasOwn(data, "departmentId") || Object.hasOwn(data, "positionId")) {
            data.departmentId = references.departmentId;
            data.positionId = references.positionId ?? null;
        }
        if (Object.hasOwn(data, "status")) {
            if (data.status === "Open") {
                data.publishedAt = existing.publishedAt || new Date();
            } else if (data.status === "Draft") {
                data.publishedAt = null;
            } else {
                data.publishedAt = existing.publishedAt;
            }
        }
        const vacancy = await prisma.$transaction(async (transaction) => {
            const updated = await transaction.jobVacancy.update({
                where: { vacancyId },
                data,
                select: vacancySelect
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "vacancy_updated",
                "job_vacancy",
                vacancyId,
                { status: updated.status }
            );
            return updated;
        });
        return res.status(200).json({ vacancy });
    } catch (error) {
        return handleDatabaseError(res, "Unable to update vacancy", error);
    }
}

async function deleteVacancy(req, res) {
    const vacancyId = parseId(req.params.vacancyId);
    if (!vacancyId) {
        return res.status(400).json({ error: "A valid vacancy ID is required." });
    }
    try {
        const vacancy = await prisma.jobVacancy.findUnique({
            where: { vacancyId },
            select: { vacancyId: true, jobTitle: true }
        });
        if (!vacancy) {
            return res.status(404).json({ error: "Vacancy not found." });
        }
        const applicationCount = await prisma.jobApplication.count({ where: { vacancyId } });
        if (applicationCount > 0) {
            return res.status(409).json({
                error: "Vacancies with applications cannot be deleted. Close the vacancy instead."
            });
        }
        await prisma.$transaction(async (transaction) => {
            await transaction.jobVacancy.delete({ where: { vacancyId } });
            await writeAudit(
                transaction,
                req.auth.userId,
                "vacancy_deleted",
                "job_vacancy",
                vacancyId,
                { jobTitle: vacancy.jobTitle }
            );
        });
        return res.status(204).end();
    } catch (error) {
        return handleDatabaseError(res, "Unable to delete vacancy", error);
    }
}

async function listApplications(req, res) {
    const vacancyId = parseId(req.params.vacancyId);
    if (!vacancyId) {
        return res.status(400).json({ error: "A valid vacancy ID is required." });
    }
    try {
        const vacancy = await prisma.jobVacancy.findUnique({
            where: { vacancyId },
            select: { vacancyId: true }
        });
        if (!vacancy) {
            return res.status(404).json({ error: "Vacancy not found." });
        }
        const applications = await prisma.jobApplication.findMany({
            where: { vacancyId },
            select: applicationSelect,
            orderBy: [{ applicationDate: "desc" }, { applicationId: "desc" }]
        });
        return res.status(200).json({ applications });
    } catch (error) {
        return handleDatabaseError(res, "Unable to list applications", error);
    }
}

async function createApplication(req, res) {
    const vacancyId = parseId(req.params.vacancyId);
    const validation = validateApplicationBody(req.body);
    if (!vacancyId) {
        return res.status(400).json({ error: "A valid vacancy ID is required." });
    }
    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }
    try {
        const application = await prisma.$transaction(async (transaction) => {
            const vacancy = await transaction.jobVacancy.findUnique({
                where: { vacancyId },
                select: { vacancyId: true, status: true }
            });
            if (!vacancy) {
                return { error: "Vacancy not found.", status: 404 };
            }
            if (vacancy.status !== "Open") {
                return { error: "Applications can only be added to open vacancies.", status: 409 };
            }
            const normalizedEmail = validation.value.email;
            let candidate = await transaction.candidate.findFirst({
                where: { email: { equals: normalizedEmail, mode: "insensitive" } },
                select: { candidateId: true }
            });
            if (candidate) {
                const duplicate = await transaction.jobApplication.findFirst({
                    where: { candidateId: candidate.candidateId, vacancyId },
                    select: { applicationId: true }
                });
                if (duplicate) {
                    return { error: "This candidate already has an application for the vacancy.", status: 409 };
                }
            } else {
                candidate = await transaction.candidate.create({
                    data: validation.value,
                    select: { candidateId: true }
                });
            }
            const created = await transaction.jobApplication.create({
                data: { candidateId: candidate.candidateId, vacancyId },
                select: applicationSelect
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "application_created",
                "job_application",
                created.applicationId,
                { vacancyId, candidateId: candidate.candidateId }
            );
            return { application: created };
        });
        if (application.error) {
            return res.status(application.status).json({ error: application.error });
        }
        return res.status(201).json({ application: application.application });
    } catch (error) {
        return handleDatabaseError(res, "Unable to create application", error);
    }
}

async function getApplication(req, res) {
    const applicationId = parseId(req.params.applicationId);
    if (!applicationId) {
        return res.status(400).json({ error: "A valid application ID is required." });
    }
    try {
        const application = await prisma.jobApplication.findUnique({
            where: { applicationId },
            select: applicationSelect
        });
        if (!application) {
            return res.status(404).json({ error: "Application not found." });
        }
        return res.status(200).json({ application });
    } catch (error) {
        return handleDatabaseError(res, "Unable to get application", error);
    }
}

async function updateApplicationStatus(req, res) {
    const applicationId = parseId(req.params.applicationId);
    if (!applicationId || !isObject(req.body)) {
        return res.status(400).json({ error: "A valid application ID and JSON body are required." });
    }
    const keys = Object.keys(req.body);
    if (keys.length !== 1 || keys[0] !== "status" || !applicationStatuses.has(req.body.status)) {
        return res.status(400).json({
            error: `status must be one of: ${[...applicationStatuses].join(", ")}.`
        });
    }
    try {
        const application = await prisma.$transaction(async (transaction) => {
            const updated = await transaction.jobApplication.update({
                where: { applicationId },
                data: { status: req.body.status },
                select: applicationSelect
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "application_status_updated",
                "job_application",
                applicationId,
                { status: updated.status }
            );
            return updated;
        });
        return res.status(200).json({ application });
    } catch (error) {
        return handleDatabaseError(res, "Unable to update application status", error);
    }
}

module.exports = {
    createApplication,
    createVacancy,
    deleteVacancy,
    getApplication,
    getVacancy,
    listApplications,
    listVacancies,
    updateApplicationStatus,
    updateVacancy
};

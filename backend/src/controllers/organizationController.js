const models = require("../models");
const { validateDeletionRequest } = require("../utils/deletion");

// Employment history is effective-dated; updates close the prior period instead of overwriting it.
const DAY_MS = 24 * 60 * 60 * 1000;
const EMPLOYMENT_STATUSES = new Set(["Active", "Leave"]);

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value
        ? null
        : parsed;
}

function normalizeName(value, field) {
    if (typeof value !== "string") {
        return { error: `${field} must be a non-empty string of 100 characters or fewer.` };
    }
    const name = value.trim();
    if (!name || name.length > 100) {
        return { error: `${field} must be a non-empty string of 100 characters or fewer.` };
    }
    return { value: name };
}

function normalizeDescription(value) {
    if (value === null) return { value: null };
    if (typeof value !== "string" || value.length > 5000) {
        return { error: "description must be a string of 5000 characters or fewer." };
    }
    return { value: value.trim() || null };
}

function validateDepartmentBody(body, partial = false) {
    if (!isObject(body)) return { error: "Request body must be a JSON object." };
    const allowed = ["name", "description"];
    const unsupported = Object.keys(body).filter((field) => !allowed.includes(field));
    if (unsupported.length) return { error: `Unsupported fields: ${unsupported.join(", ")}.` };
    if (Object.keys(body).length === 0 || (!partial && !Object.hasOwn(body, "name"))) {
        return { error: "name is required." };
    }
    const value = {};
    if (Object.hasOwn(body, "name")) {
        const name = normalizeName(body.name, "name");
        if (name.error) return name;
        value.name = name.value;
    }
    if (Object.hasOwn(body, "description")) {
        const description = normalizeDescription(body.description);
        if (description.error) return description;
        value.description = description.value;
    }
    return { value };
}

async function writeAudit(transaction, userId, action, entityType, entityId, details = {}) {
    await transaction.securityAudit.create({
        data: { userId, action, entityType, entityId, details }
    });
}

async function listDepartments(req, res) {
    try {
        const departments = await models.department.list({
            where: { deletedAt: null },
            orderBy: { name: "asc" },
            select: {
                departmentId: true,
                name: true,
                description: true,
                _count: {
                    select: {
                        employees: { where: { deletedAt: null } },
                        positions: { where: { deletedAt: null } },
                        vacancies: true
                    }
                }
            }
        });
        return res.status(200).json({ departments });
    } catch (error) {
        console.error("Unable to list departments:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to list departments." });
    }
}

async function createDepartment(req, res) {
    const validation = validateDepartmentBody(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const { name, description } = validation.value;

    try {
        const duplicate = await models.department.findFirst({
            where: { deletedAt: null, name: { equals: name, mode: "insensitive" } },
            select: { departmentId: true }
        });
        if (duplicate) {
            return res.status(409).json({ error: "A department with this name already exists." });
        }
        const department = await models.withTransaction(async (transaction) => {
            const created = await transaction.department.create({ data: { name, description } });
            await writeAudit(
                transaction,
                req.auth.userId,
                "department_created",
                "department",
                created.departmentId,
                {
                    name: created.name,
                    ...(created.description !== undefined && { description: created.description })
                }
            );
            return created;
        });
        return res.status(201).json({ department });
    } catch (error) {
        if (error && error.code === "P2002") {
            return res.status(409).json({ error: "A department with this name already exists." });
        }
        console.error("Unable to create department:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to create department." });
    }
}

async function updateDepartment(req, res) {
    const departmentId = parseId(req.params.departmentId);
    const validation = validateDepartmentBody(req.body, true);
    if (!departmentId || validation.error) {
        return res.status(400).json({ error: "A valid department ID and JSON body are required." });
    }
    const values = validation.value;
    try {
        const existing = await models.department.findFirst({ where: { departmentId, deletedAt: null } });
        if (!existing) {
            return res.status(404).json({ error: "Department not found." });
        }
        if (values.name !== undefined) {
            const duplicate = await models.department.findFirst({
                where: {
                    departmentId: { not: departmentId },
                    deletedAt: null,
                    name: { equals: values.name, mode: "insensitive" }
                },
                select: { departmentId: true }
            });
            if (duplicate) {
                return res.status(409).json({ error: "A department with this name already exists." });
            }
        }
        const department = await models.withTransaction(async (transaction) => {
            const updated = await transaction.department.update({
                where: { departmentId },
                data: values
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "department_updated",
                "department",
                departmentId,
                {
                    oldName: existing.name,
                    newName: values.name ?? existing.name,
                    ...(Object.hasOwn(values, "description") ? {
                        oldDescription: existing.description,
                        newDescription: values.description
                    } : {})
                }
            );
            return updated;
        });
        return res.status(200).json({ department });
    } catch (error) {
        if (error && error.code === "P2002") {
            return res.status(409).json({ error: "A department with this name already exists." });
        }
        console.error("Unable to update department:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to update department." });
    }
}

async function deleteDepartment(req, res) {
    const departmentId = parseId(req.params.departmentId);
    if (!departmentId) {
        return res.status(400).json({ error: "A valid department ID is required." });
    }
    const validation = validateDeletionRequest(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    try {
        const didDelete = await models.withTransaction(async (transaction) => {
            const department = await transaction.department.findFirst({
                where: { departmentId, deletedAt: null },
                select: { name: true }
            });
            if (!department) return false;
            const deletedAt = new Date();
            await transaction.department.update({
                where: { departmentId },
                data: { deletedAt }
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "department_deleted",
                "department",
                departmentId,
                { name: department.name, reason: validation.value.reason, deletedAt: deletedAt.toISOString() }
            );
            return true;
        });
        if (!didDelete) return res.status(404).json({ error: "Department not found." });
        return res.status(204).end();
    } catch (error) {
        if (error && error.code === "P2003") {
            return res.status(409).json({ error: "Department is referenced by other records and cannot be deleted." });
        }
        console.error("Unable to delete department:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to delete department." });
    }
}

async function listPositions(req, res) {
    const departmentId = req.query.departmentId === undefined ? null : parseId(req.query.departmentId);
    if (req.query.departmentId !== undefined && !departmentId) {
        return res.status(400).json({ error: "departmentId must be a positive integer." });
    }
    const unsupported = Object.keys(req.query).filter((key) => key !== "departmentId");
    if (unsupported.length) {
        return res.status(400).json({
            error: `These query parameters are not supported: ${unsupported.join(", ")}.`
        });
    }
    try {
        const positions = await models.jobPosition.list({
            where: {
                deletedAt: null,
                department: { deletedAt: null },
                ...(departmentId ? { departmentId } : {})
            },
            orderBy: [{ departmentId: "asc" }, { name: "asc" }],
            select: {
                positionId: true,
                name: true,
                description: true,
                departmentId: true,
                department: { select: { departmentId: true, name: true } },
                _count: {
                    select: {
                        employees: { where: { deletedAt: null } },
                        vacancies: true
                    }
                }
            }
        });
        return res.status(200).json({ positions });
    } catch (error) {
        console.error("Unable to list positions:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to list positions." });
    }
}

function validatePositionBody(body, partial = false) {
    if (!isObject(body)) {
        return { error: "Request body must be a JSON object." };
    }
    const allowed = ["name", "departmentId", "description"];
    const unsupported = Object.keys(body).filter((field) => !allowed.includes(field));
    if (unsupported.length || Object.keys(body).length === 0) {
        return { error: unsupported.length ? `Unsupported fields: ${unsupported.join(", ")}.` : "At least one field is required." };
    }
    if (!partial && (!Object.hasOwn(body, "name") || !Object.hasOwn(body, "departmentId"))) {
        return { error: "name and departmentId are required." };
    }
    const value = {};
    if (Object.hasOwn(body, "name")) {
        const name = normalizeName(body.name, "name");
        if (name.error) return name;
        value.name = name.value;
    }
    if (Object.hasOwn(body, "departmentId")) {
        const departmentId = parseId(body.departmentId);
        if (!departmentId) return { error: "departmentId must be a positive integer." };
        value.departmentId = departmentId;
    }
    if (Object.hasOwn(body, "description")) {
        const description = normalizeDescription(body.description);
        if (description.error) return description;
        value.description = description.value;
    }
    return { value };
}

async function createPosition(req, res) {
    const validation = validatePositionBody(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const { name, departmentId } = validation.value;
    try {
        const department = await models.department.findFirst({
            where: { departmentId, deletedAt: null },
            select: { departmentId: true }
        });
        if (!department) {
            return res.status(400).json({ error: "departmentId does not identify an existing department." });
        }
        const duplicate = await models.jobPosition.findFirst({
            where: { departmentId, deletedAt: null, name: { equals: name, mode: "insensitive" } },
            select: { positionId: true }
        });
        if (duplicate) {
            return res.status(409).json({ error: "A position with this name already exists in the department." });
        }
        const position = await models.withTransaction(async (transaction) => {
            const created = await transaction.jobPosition.create({
                data: { name, departmentId, description: validation.value.description },
                include: { department: { select: { departmentId: true, name: true } } }
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "position_created",
                "job_position",
                created.positionId,
                {
                    name: created.name,
                    departmentId,
                    ...(created.description !== undefined && { description: created.description })
                }
            );
            return created;
        });
        return res.status(201).json({ position });
    } catch (error) {
        if (error && error.code === "P2002") {
            return res.status(409).json({ error: "A position with this name already exists in the department." });
        }
        console.error("Unable to create position:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to create position." });
    }
}

async function updatePosition(req, res) {
    const positionId = parseId(req.params.positionId);
    const validation = validatePositionBody(req.body, true);
    if (!positionId || validation.error) {
        return res.status(400).json({ error: validation.error || "A valid position ID is required." });
    }
    const values = validation.value;
    try {
        const existing = await models.jobPosition.findFirst({ where: { positionId, deletedAt: null } });
        if (!existing) return res.status(404).json({ error: "Position not found." });
        if (values.departmentId !== undefined && values.departmentId !== existing.departmentId) {
            const [employeeCount, employmentCount, vacancyCount] = await Promise.all([
                models.employee.count({ where: { positionId } }),
                models.employmentRecord.count({ where: { positionId } }),
                models.jobVacancy.count({ where: { positionId } })
            ]);
            if (employeeCount || employmentCount || vacancyCount) {
                return res.status(409).json({
                    error: "A position assigned to employees, employment history, or vacancies cannot be moved."
                });
            }
            const department = await models.department.findFirst({
                where: { departmentId: values.departmentId, deletedAt: null },
                select: { departmentId: true }
            });
            if (!department) {
                return res.status(400).json({ error: "departmentId does not identify an existing department." });
            }
        }
        const departmentId = values.departmentId === undefined ? existing.departmentId : values.departmentId;
        const name = values.name === undefined ? existing.name : values.name;
        const duplicate = await models.jobPosition.findFirst({
            where: {
                positionId: { not: positionId },
                departmentId,
                deletedAt: null,
                name: { equals: name, mode: "insensitive" }
            },
            select: { positionId: true }
        });
        if (duplicate) {
            return res.status(409).json({ error: "A position with this name already exists in the department." });
        }
        const position = await models.withTransaction(async (transaction) => {
            const updated = await transaction.jobPosition.update({
                where: { positionId },
                data: { ...values, name, departmentId },
                include: { department: { select: { departmentId: true, name: true } } }
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "position_updated",
                "job_position",
                positionId,
                { oldName: existing.name, name, oldDepartmentId: existing.departmentId, departmentId }
            );
            return updated;
        });
        return res.status(200).json({ position });
    } catch (error) {
        if (error && (error.code === "P2002" || error.code === "P2003")) {
            return res.status(409).json({ error: "Position name or department conflicts with existing assignments." });
        }
        console.error("Unable to update position:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to update position." });
    }
}

async function deletePosition(req, res) {
    const positionId = parseId(req.params.positionId);
    if (!positionId) return res.status(400).json({ error: "A valid position ID is required." });
    const validation = validateDeletionRequest(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    try {
        const didDelete = await models.withTransaction(async (transaction) => {
            const position = await transaction.jobPosition.findFirst({
                where: { positionId, deletedAt: null },
                select: { name: true, departmentId: true }
            });
            if (!position) return false;
            const deletedAt = new Date();
            await transaction.jobPosition.update({
                where: { positionId },
                data: { deletedAt }
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "position_deleted",
                "job_position",
                positionId,
                {
                    name: position.name,
                    departmentId: position.departmentId,
                    reason: validation.value.reason,
                    deletedAt: deletedAt.toISOString()
                }
            );
            return true;
        });
        if (!didDelete) return res.status(404).json({ error: "Position not found." });
        return res.status(204).end();
    } catch (error) {
        if (error && error.code === "P2003") {
            return res.status(409).json({ error: "Position is referenced by other records and cannot be deleted." });
        }
        console.error("Unable to delete position:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to delete position." });
    }
}

function validateEmploymentInput(body, { reactivation = false } = {}) {
    if (!isObject(body)) return { error: "Request body must be a JSON object." };
    const fields = ["startDate", "departmentId", "positionId", "employmentStatus"];
    const allowedFields = reactivation ? fields.filter((field) => field !== "employmentStatus") : fields;
    const unsupported = Object.keys(body).filter((field) => !allowedFields.includes(field));
    if (unsupported.length) return { error: `Unsupported fields: ${unsupported.join(", ")}.` };
    if (!Object.hasOwn(body, "startDate") || !Object.hasOwn(body, "departmentId")) {
        return { error: "startDate and departmentId are required." };
    }
    const startDate = parseDate(body.startDate);
    if (!startDate) return { error: "startDate must be a valid YYYY-MM-DD date." };
    const departmentId = parseId(body.departmentId);
    if (!departmentId) return { error: "departmentId must be a positive integer." };
    const positionId = body.positionId === undefined || body.positionId === null
        ? null
        : parseId(body.positionId);
    if (body.positionId !== undefined && body.positionId !== null && !positionId) {
        return { error: "positionId must be a positive integer or null." };
    }
    const employmentStatus = reactivation
        ? "Active"
        : body.employmentStatus === undefined ? "Active" : body.employmentStatus;
    if (!EMPLOYMENT_STATUSES.has(employmentStatus)) {
        return { error: "employmentStatus must be Active or Leave." };
    }
    return { value: { startDate, departmentId, positionId, employmentStatus } };
}

function intervalsOverlap(startDate, endDate, record) {
    return startDate <= (record.endDate || new Date("9999-12-31T00:00:00.000Z"))
        && (endDate === null || record.startDate <= endDate)
        && (record.endDate === null || record.endDate >= startDate);
}

async function lockEmployeeHistory(transaction, employeeId) {
    await transaction.acquireEmployeeAdvisoryLock(employeeId);
}

async function addEmploymentRecord(transaction, employee, values, actorUserId, allowInactive = false) {
    await lockEmployeeHistory(transaction, employee.employeeId);
    const currentEmployee = await transaction.employee.findBy({
        where: { employeeId: employee.employeeId, deletedAt: null },
        select: { isActive: true }
    });
    if (!currentEmployee) {
        return { error: "Employee not found.", status: 404 };
    }
    if (allowInactive && currentEmployee.isActive) {
        return { error: "Employee is already active.", status: 409 };
    }
    if (!allowInactive && !currentEmployee.isActive) {
        return { error: "Employment history cannot be changed for an inactive employee.", status: 409 };
    }
    const department = await transaction.department.findBy({
        where: { departmentId: values.departmentId, deletedAt: null },
        select: { departmentId: true, name: true }
    });
    if (!department) return { error: "departmentId does not identify an existing department.", status: 400 };
    let positionName = null;
    if (values.positionId) {
        const position = await transaction.jobPosition.findFirst({
            where: {
                positionId: values.positionId,
                departmentId: values.departmentId,
                deletedAt: null
            },
            select: { positionId: true, name: true }
        });
        if (!position) {
            return { error: "positionId must identify a position in the selected department.", status: 400 };
        }
        positionName = position.name;
    }

    const records = await transaction.employmentRecord.list({
        where: { employeeId: employee.employeeId },
        select: {
            employmentRecordId: true,
            startDate: true,
            endDate: true,
            employmentStatus: true
        },
        orderBy: { startDate: "asc" }
    });
    const current = records.find((record) => record.endDate === null);
    if (current && current.startDate >= values.startDate) {
        return { error: "A new employment period must start after the current period begins.", status: 409 };
    }
    if (records.some((record) => record !== current && intervalsOverlap(values.startDate, null, record))) {
        return { error: "Employment date ranges cannot overlap; end dates are inclusive.", status: 409 };
    }
    if (current) {
        await transaction.employmentRecord.update({
            where: { employmentRecordId: current.employmentRecordId },
            data: {
                endDate: new Date(values.startDate.getTime() - DAY_MS)
            }
        });
    }
    const created = await transaction.employmentRecord.create({
        data: {
            employeeId: employee.employeeId,
            departmentId: values.departmentId,
            departmentName: department.name,
            positionId: values.positionId,
            positionName,
            employmentStatus: values.employmentStatus,
            startDate: values.startDate,
            createdByUserId: actorUserId
        },
        include: {
            department: { select: { departmentId: true, name: true } },
            position: { select: { positionId: true, name: true } }
        }
    });
    await transaction.employee.update({
        where: { employeeId: employee.employeeId },
        data: {
            departmentId: values.departmentId,
            positionId: values.positionId,
            ...(allowInactive ? { isActive: true } : {})
        }
    });
    await writeAudit(
        transaction,
        actorUserId,
        allowInactive ? "employee_reactivated" : "employment_record_created",
        "employee",
        employee.employeeId,
        {
            employmentRecordId: created.employmentRecordId,
            departmentId: values.departmentId,
            positionId: values.positionId,
            employmentStatus: values.employmentStatus,
            startDate: values.startDate.toISOString().slice(0, 10)
        }
    );
    return { record: created };
}

async function listEmploymentHistory(req, res) {
    const employeeId = parseId(req.params.employeeId);
    if (!employeeId) return res.status(400).json({ error: "A valid employee ID is required." });
    try {
        const records = await models.employmentRecord.list({
            where: { employeeId },
            orderBy: [{ startDate: "desc" }, { employmentRecordId: "desc" }],
            include: {
                department: { select: { departmentId: true, name: true } },
                position: { select: { positionId: true, name: true } }
            }
        });
        return res.status(200).json({ employmentHistory: records });
    } catch (error) {
        console.error("Unable to list employment history:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to list employment history." });
    }
}

async function createEmploymentRecord(req, res) {
    const employeeId = parseId(req.params.employeeId);
    const validation = validateEmploymentInput(req.body);
    if (!employeeId || validation.error) {
        return res.status(400).json({ error: validation.error || "A valid employee ID is required." });
    }
    try {
        const result = await models.withTransaction(async (transaction) => {
            const employee = await transaction.employee.findBy({
                where: { employeeId, deletedAt: null },
                select: { employeeId: true, isActive: true }
            });
            if (!employee) return { error: "Employee not found.", status: 404 };
            return addEmploymentRecord(transaction, employee, validation.value, req.auth.userId);
        });
        if (result.error) return res.status(result.status).json({ error: result.error });
        return res.status(201).json({ employmentRecord: result.record });
    } catch (error) {
        console.error("Unable to create employment record:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to create employment record." });
    }
}

async function offboardEmployee(req, res) {
    const employeeId = parseId(req.params.employeeId);
    if (!isObject(req.body) || Object.keys(req.body).some((field) => field !== "effectiveDate")) {
        return res.status(400).json({ error: "Only an effectiveDate field is supported." });
    }
    const effectiveDate = req.body && parseDate(req.body.effectiveDate);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    if (!employeeId || !effectiveDate || effectiveDate > today) {
        return res.status(400).json({ error: "A valid employee ID and effectiveDate no later than today are required." });
    }
    try {
        const result = await models.withTransaction(async (transaction) => {
            await lockEmployeeHistory(transaction, employeeId);
            const employee = await transaction.employee.findBy({
                where: { employeeId, deletedAt: null },
                select: { employeeId: true, userId: true, isActive: true }
            });
            if (!employee) return { error: "Employee not found.", status: 404 };
            if (!employee.isActive) return { error: "Employee is already inactive.", status: 409 };
            const current = await transaction.employmentRecord.findFirst({
                where: { employeeId, endDate: null },
                orderBy: { startDate: "desc" }
            });
            if (current && current.startDate > effectiveDate) {
                return { error: "Offboarding date cannot precede the current employment period.", status: 409 };
            }
            if (current) {
                await transaction.employmentRecord.update({
                    where: { employmentRecordId: current.employmentRecordId },
                    data: { endDate: effectiveDate, employmentStatus: "Terminated" }
                });
            }
            await transaction.employee.update({
                where: { employeeId },
                data: { isActive: false }
            });
            if (employee.userId) {
                await transaction.session.deleteMany({ where: { userId: employee.userId } });
                await transaction.otpChallenge.updateMany({
                    where: { userId: employee.userId, consumedAt: null },
                    data: { consumedAt: new Date() }
                });
            }
            await writeAudit(
                transaction,
                req.auth.userId,
                "employee_offboarded",
                "employee",
                employeeId,
                { effectiveDate: effectiveDate.toISOString().slice(0, 10) }
            );
            return { employeeId, isActive: false };
        });
        if (result.error) return res.status(result.status).json({ error: result.error });
        return res.status(200).json({ message: "Employee offboarded successfully.", employee: result });
    } catch (error) {
        console.error("Unable to offboard employee:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to offboard employee." });
    }
}

async function reactivateEmployee(req, res) {
    const employeeId = parseId(req.params.employeeId);
    const validation = validateEmploymentInput(req.body, { reactivation: true });
    if (!employeeId || validation.error) {
        return res.status(400).json({ error: validation.error || "A valid employee ID is required." });
    }
    try {
        const result = await models.withTransaction(async (transaction) => {
            const employee = await transaction.employee.findBy({
                where: { employeeId, deletedAt: null },
                select: { employeeId: true, isActive: true }
            });
            if (!employee) return { error: "Employee not found.", status: 404 };
            if (employee.isActive) return { error: "Employee is already active.", status: 409 };
            return addEmploymentRecord(
                transaction,
                employee,
                validation.value,
                req.auth.userId,
                true
            );
        });
        if (result.error) return res.status(result.status).json({ error: result.error });
        return res.status(200).json({
            message: "Employee reactivated successfully.",
            employmentRecord: result.record
        });
    } catch (error) {
        console.error("Unable to reactivate employee:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to reactivate employee." });
    }
}

module.exports = {
    listDepartments,
    createDepartment,
    updateDepartment,
    deleteDepartment,
    listPositions,
    createPosition,
    updatePosition,
    deletePosition,
    listEmploymentHistory,
    createEmploymentRecord,
    offboardEmployee,
    reactivateEmployee
};

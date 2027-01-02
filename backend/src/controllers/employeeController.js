const models = require("../models");
const { hashPassword } = require("../utils/password");
const { validateDeletionRequest } = require("../utils/deletion");
const { getManagedEmployeeWhere } = require("../utils/employeeManagerAccess");

// Validate onboarding data before hashing credentials or creating linked employee records.
function validateRegistration(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Request body must be a JSON object." };
    }

    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = body.password;
    const phone = body.phone === undefined || body.phone === null
        ? null
        : typeof body.phone === "string" ? body.phone.trim() : undefined;

    if (!fullName || fullName.length > 150) {
        return { error: "fullName is required and must be 150 characters or fewer." };
    }

    if (
        !email
        || email.length > 150
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
        return { error: "A valid email address of 150 characters or fewer is required." };
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
        return { error: "password is required and must be between 8 and 128 characters." };
    }

    if (phone === undefined || (phone !== null && phone.length > 20)) {
        return { error: "phone must be a string of 20 characters or fewer." };
    }

    return { value: { fullName, email, password, phone } };
}

async function registerEmployee(req, res) {
    const validation = validateRegistration(req.body);

    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }

    const { fullName, email, password, phone } = validation.value;

    try {
        const [existingUser, existingEmployee] = await Promise.all([
            models.user.findBy({ where: { email } }),
            models.employee.findBy({ where: { email } })
        ]);

        if (existingUser || existingEmployee) {
            return res.status(409).json({ error: "An employee account with this email already exists." });
        }

        const passwordHash = await hashPassword(password);
        const employee = await models.employee.create({
            data: {
                fullName,
                email,
                phone,
                user: {
                    create: { email, passwordHash }
                }
            },
            select: {
                employeeId: true,
                fullName: true,
                email: true,
                phone: true,
                user: {
                    select: {
                        userId: true,
                        email: true
                    }
                }
            }
        });

        return res.status(201).json({
            message: "Employee registered successfully.",
            employee: {
                employeeId: employee.employeeId,
                fullName: employee.fullName,
                email: employee.email,
                phone: employee.phone
            },
            account: employee.user
        });
    } catch (error) {
        if (error && error.code === "P2002") {
            return res.status(409).json({ error: "An employee account with this email already exists." });
        }

        console.error(
            "Unable to register employee:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to register employee." });
    }
}

async function getOwnProfile(req, res) {
    try {
        const employee = await models.employee.findBy({
            where: { userId: req.auth.userId, deletedAt: null },
            select: {
                employeeId: true,
                fullName: true,
                email: true,
                phone: true
            }
        });

        if (!employee) {
            return res.status(404).json({ error: "Employee profile not found." });
        }

        return res.status(200).json({ employee });
    } catch (error) {
        console.error(
            "Unable to retrieve employee profile:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to retrieve employee profile." });
    }
}

function validateProfileUpdate(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Request body must be a JSON object." };
    }

    const fields = Object.keys(body);

    if (fields.length === 0) {
        return { error: "At least one editable profile field is required." };
    }

    const unsupportedFields = fields.filter((field) => !["fullName", "phone"].includes(field));

    if (unsupportedFields.length > 0) {
        return { error: `These fields cannot be updated: ${unsupportedFields.join(", ")}.` };
    }

    const value = {};

    if (Object.prototype.hasOwnProperty.call(body, "fullName")) {
        if (typeof body.fullName !== "string") {
            return { error: "fullName must be a non-empty string of 150 characters or fewer." };
        }

        const fullName = body.fullName.trim();

        if (!fullName || fullName.length > 150) {
            return { error: "fullName must be a non-empty string of 150 characters or fewer." };
        }

        value.fullName = fullName;
    }

    if (Object.prototype.hasOwnProperty.call(body, "phone")) {
        if (body.phone !== null && typeof body.phone !== "string") {
            return { error: "phone must be a string of 20 characters or fewer, or null." };
        }

        const phone = typeof body.phone === "string" ? body.phone.trim() : null;

        if (phone !== null && phone.length > 20) {
            return { error: "phone must be a string of 20 characters or fewer, or null." };
        }

        value.phone = phone || null;
    }

    return { value };
}

async function persistEmployeeChanges(transaction, existing, values, actorUserId) {
    const oldValues = {};
    const newValues = {};

    for (const [field, newValue] of Object.entries(values)) {
        if (existing[field] !== newValue) {
            oldValues[field] = existing[field];
            newValues[field] = newValue;
        }
    }

    if (Object.keys(newValues).length === 0) {
        return {
            employee: {
                employeeId: existing.employeeId,
                fullName: existing.fullName,
                email: existing.email,
                phone: existing.phone
            },
            changed: false
        };
    }

    if (Object.prototype.hasOwnProperty.call(newValues, "email") && existing.userId) {
        await transaction.user.update({
            where: { userId: existing.userId },
            data: { email: newValues.email }
        });
    }

    const employee = await transaction.employee.update({
        where: { employeeId: existing.employeeId },
        data: newValues,
        select: {
            employeeId: true,
            fullName: true,
            email: true,
            phone: true
        }
    });

    await transaction.employeeProfileAudit.create({
        data: {
            employeeId: existing.employeeId,
            actorUserId,
            changedFields: Object.keys(newValues),
            oldValues,
            newValues
        }
    });

    return { employee, changed: true };
}

async function updateOwnProfile(req, res) {
    const validation = validateProfileUpdate(req.body);

    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }

    try {
        const result = await models.withTransaction(async (transaction) => {
            const existing = await transaction.employee.findBy({
                where: { userId: req.auth.userId, deletedAt: null },
                select: {
                    employeeId: true,
                    userId: true,
                    fullName: true,
                    email: true,
                    phone: true
                }
            });

            if (!existing) {
                return null;
            }

            return persistEmployeeChanges(
                transaction,
                existing,
                validation.value,
                req.auth.userId
            );
        });

        if (!result) {
            return res.status(404).json({ error: "Employee profile not found." });
        }

        return res.status(200).json({
            message: result.changed ? "Employee profile updated successfully." : "No profile changes to save.",
            employee: result.employee
        });
    } catch (error) {
        console.error(
            "Unable to update employee profile:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to update employee profile." });
    }
}

function validateEmployeeListQuery(query) {
    const allowedFields = ["page", "limit", "search", "fullName", "email", "phone", "departmentId", "isActive"];
    const unsupportedFields = Object.keys(query).filter((field) => !allowedFields.includes(field));

    if (unsupportedFields.length > 0) {
        return { error: `These query parameters are not supported: ${unsupportedFields.join(", ")}.` };
    }

    const page = query.page === undefined ? 1 : Number(query.page);
    const limit = query.limit === undefined ? 20 : Number(query.limit);

    if (!Number.isSafeInteger(page) || page < 1) {
        return { error: "page must be a positive integer." };
    }

    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        return { error: "limit must be an integer between 1 and 100." };
    }

    const filters = {};

    if (query.departmentId !== undefined) {
        const departmentId = Number(query.departmentId);
        if (!Number.isSafeInteger(departmentId) || departmentId < 1) {
            return { error: "departmentId must be a positive integer." };
        }
        filters.departmentId = departmentId;
    }

    if (query.isActive !== undefined) {
        if (query.isActive !== "true" && query.isActive !== "false") {
            return { error: "isActive must be true or false." };
        }
        filters.isActive = query.isActive === "true";
    }

    for (const field of ["fullName", "email", "phone"]) {
        if (query[field] !== undefined) {
            if (typeof query[field] !== "string" || !query[field].trim()) {
                return { error: `${field} filter must be a non-empty string.` };
            }
            filters[field] = { contains: query[field].trim(), mode: "insensitive" };
        }
    }

    if (query.search !== undefined && typeof query.search !== "string") {
        return { error: "search must be a non-empty string." };
    }

    const search = query.search === undefined ? "" : query.search.trim();

    if (query.search !== undefined && !search) {
        return { error: "search must be a non-empty string." };
    }

    if (search) {
        filters.OR = ["fullName", "email", "phone"].map((field) => ({
            [field]: { contains: search, mode: "insensitive" }
        }));
    }

    return {
        value: {
            page,
            limit,
            skip: (page - 1) * limit,
            where: filters
        }
    };
}

async function listEmployees(req, res) {
    const validation = validateEmployeeListQuery(req.query || {});

    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }

    const { page, limit, skip, where: queryWhere } = validation.value;

    try {
        const managerAssignment = req.auth?.userId
            ? await models.userRole.findFirst({
                where: {
                    userId: req.auth.userId,
                    role: { roleName: { in: ["Department Manager"] } }
                },
                select: { userId: true }
            })
            : null;
        let where = queryWhere;
        if (managerAssignment) {
            const manager = await models.employee.findFirst({
                where: { userId: req.auth.userId, deletedAt: null },
                select: { fullName: true }
            });
            if (!manager?.fullName?.trim()) {
                return res.status(200).json({
                    employees: [],
                    pagination: { page, limit, total: 0, totalPages: 0 }
                });
            }
            where = { ...queryWhere, ...getManagedEmployeeWhere(manager.fullName.trim()) };
        }
        const [employees, total] = await Promise.all([
            models.employee.list({
                where: { ...where, deletedAt: null },
                skip,
                take: limit,
                orderBy: { employeeId: "asc" },
                select: {
                    employeeId: true,
                    fullName: true,
                    email: true,
                    phone: true,
                    isActive: true,
                    department: { select: { departmentId: true, name: true } },
                    position: { select: { positionId: true, name: true } },
                    employmentRecords: {
                        where: { endDate: null },
                        orderBy: { startDate: "desc" },
                        take: 1,
                        select: {
                            startDate: true,
                            employmentStatus: true,
                            employmentType: true,
                            managerName: true,
                            workLocation: true,
                            companyName: true
                        }
                    }
                }
            }),
            models.employee.count({ where: { ...where, deletedAt: null } })
        ]);

        return res.status(200).json({
            employees,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error(
            "Unable to list employees:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to list employees." });
    }
}

async function deleteEmployee(req, res) {
    const employeeId = Number(req.params.employeeId);
    if (!Number.isSafeInteger(employeeId) || employeeId < 1) {
        return res.status(400).json({ error: "employeeId must be a positive integer." });
    }

    const validation = validateDeletionRequest(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });

    try {
        const result = await models.withTransaction(async (transaction) => {
            const employee = await transaction.employee.findFirst({
                where: { employeeId, deletedAt: null },
                select: { employeeId: true, userId: true, fullName: true, email: true }
            });
            if (!employee) return null;

            const deletedAt = new Date();
            await transaction.employee.update({
                where: { employeeId },
                data: { deletedAt, isActive: false }
            });
            if (employee.userId) {
                await transaction.session.deleteMany({ where: { userId: employee.userId } });
                await transaction.otpChallenge.updateMany({
                    where: { userId: employee.userId, consumedAt: null },
                    data: { consumedAt: deletedAt }
                });
            }
            await transaction.securityAudit.create({
                data: {
                    userId: req.auth.userId,
                    action: "employee_deleted",
                    entityType: "employee",
                    entityId: employeeId,
                    details: {
                        name: employee.fullName,
                        email: employee.email,
                        reason: validation.value.reason,
                        deletedAt: deletedAt.toISOString()
                    }
                }
            });
            return { employeeId };
        });

        if (!result) return res.status(404).json({ error: "Employee record not found." });
        return res.status(204).end();
    } catch (error) {
        console.error(
            "Unable to delete employee:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to delete employee." });
    }
}

function validateEmployeeUpdate(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Request body must be a JSON object." };
    }

    const fields = Object.keys(body);

    if (fields.length === 0) {
        return { error: "At least one editable employee field is required." };
    }

    const unsupportedFields = fields.filter((field) => !["fullName", "email", "phone"].includes(field));

    if (unsupportedFields.length > 0) {
        return { error: `These fields cannot be updated: ${unsupportedFields.join(", ")}.` };
    }

    const value = {};

    if (Object.prototype.hasOwnProperty.call(body, "fullName")) {
        if (typeof body.fullName !== "string" || !body.fullName.trim() || body.fullName.trim().length > 150) {
            return { error: "fullName must be a non-empty string of 150 characters or fewer." };
        }

        value.fullName = body.fullName.trim();
    }

    if (Object.prototype.hasOwnProperty.call(body, "email")) {
        if (
            typeof body.email !== "string"
            || !body.email.trim()
            || body.email.trim().length > 150
            || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
        ) {
            return { error: "A valid email address of 150 characters or fewer is required." };
        }

        value.email = body.email.trim().toLowerCase();
    }

    if (Object.prototype.hasOwnProperty.call(body, "phone")) {
        if (body.phone !== null && typeof body.phone !== "string") {
            return { error: "phone must be a string of 20 characters or fewer, or null." };
        }

        const phone = typeof body.phone === "string" ? body.phone.trim() : null;

        if (phone !== null && phone.length > 20) {
            return { error: "phone must be a string of 20 characters or fewer, or null." };
        }

        value.phone = phone || null;
    }

    return { value };
}

async function updateEmployee(req, res) {
    const employeeId = Number(req.params.employeeId);

    if (!Number.isSafeInteger(employeeId) || employeeId < 1) {
        return res.status(400).json({ error: "employeeId must be a positive integer." });
    }

    const validation = validateEmployeeUpdate(req.body);

    if (validation.error) {
        return res.status(400).json({ error: validation.error });
    }

    try {
        const result = await models.withTransaction(async (transaction) => {
            const existing = await transaction.employee.findBy({
                where: { employeeId, deletedAt: null },
                select: {
                    employeeId: true,
                    userId: true,
                    fullName: true,
                    email: true,
                    phone: true
                }
            });

            if (!existing) {
                return null;
            }

            return persistEmployeeChanges(
                transaction,
                existing,
                validation.value,
                req.auth.userId
            );
        });

        if (!result) {
            return res.status(404).json({ error: "Employee record not found." });
        }

        return res.status(200).json({
            message: result.changed ? "Employee record updated successfully." : "No employee changes to save.",
            employee: result.employee
        });
    } catch (error) {
        if (error && error.code === "P2002") {
            return res.status(409).json({ error: "An employee account with this email already exists." });
        }

        console.error(
            "Unable to update employee record:",
            error && (error.code || error.name) ? error.code || error.name : "Unknown error"
        );
        return res.status(500).json({ error: "Unable to update employee record." });
    }
}

module.exports = {
    getOwnProfile,
    deleteEmployee,
    listEmployees,
    registerEmployee,
    updateEmployee,
    updateOwnProfile,
    validateEmployeeListQuery,
    validateEmployeeUpdate,
    validateProfileUpdate,
    validateRegistration
};

const { createHash, randomBytes } = require("node:crypto");
const models = require("../models");
const otpDelivery = require("../utils/otpDelivery");
const { hashPassword } = require("../utils/password");

// Profile provisioning creates linked records and a one-time setup credential as one controlled workflow.
const INVITATION_TTL_MS = 15 * 60 * 1000;
const PROFILE_FIELDS = [
    "fullName",
    "email",
    "phone",
    "dateOfBirth",
    "gender",
    "nationalId",
    "nationality",
    "maritalStatus",
    "personalEmail",
    "residentialAddress",
    "city",
    "country",
    "postalCode",
    "alternativePhone"
];
const EMPLOYMENT_TYPES = new Set(["Permanent", "Contract", "Intern", "Part-time"]);
const GENDERS = new Set(["Female", "Male", "Non-binary", "Prefer not to say"]);
const MARITAL_STATUSES = new Set(["Single", "Married", "Divorced", "Widowed", "Prefer not to say"]);

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseDate(value, field, required = false) {
    if ((value === undefined || value === null || value === "") && !required) {
        return { value: null };
    }
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return { error: `${field} must be a valid YYYY-MM-DD date.` };
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        return { error: `${field} must be a valid YYYY-MM-DD date.` };
    }
    return { value: date };
}

function parseText(value, field, { required = false, maxLength = 150 } = {}) {
    if ((value === undefined || value === null || value === "") && !required) {
        return { value: null };
    }
    if (typeof value !== "string") {
        return { error: `${field} must be a string of ${maxLength} characters or fewer.` };
    }
    const text = value.trim();
    if ((required && !text) || text.length > maxLength) {
        return { error: `${field} must be ${required ? "a non-empty " : "a "}string of ${maxLength} characters or fewer.` };
    }
    return { value: text || null };
}

function parseEmail(value, field, required = false) {
    const result = parseText(value, field, { required, maxLength: 150 });
    if (result.error || result.value === null) return result;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.value)) {
        return { error: `${field} must be a valid email address.` };
    }
    return { value: result.value.toLowerCase() };
}

function parsePhone(value, field, required = false) {
    const result = parseText(value, field, { required, maxLength: 30 });
    if (result.error || result.value === null) return result;
    let phone = result.value.replace(/[\s()-]/g, "");
    if (/^0\d{9}$/.test(phone)) phone = `+94${phone.slice(1)}`;
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
        return { error: `${field} must be a valid international phone number.` };
    }
    return { value: phone };
}

function parseEnum(value, field, values, required = false) {
    const result = parseText(value, field, { required, maxLength: 100 });
    if (result.error || result.value === null) return result;
    if (!values.has(result.value)) {
        return { error: `${field} must be one of the supported values.` };
    }
    return result;
}

function validateEmployeeData(body) {
    if (!isObject(body)) return { error: "Request body must be a JSON object." };
    const allowed = [
        ...PROFILE_FIELDS,
        "departmentId",
        "positionId",
        "startDate",
        "employmentType",
        "managerName",
        "workLocation",
        "companyName",
        "emergencyContact"
    ];
    const unsupported = Object.keys(body).filter((field) => !allowed.includes(field));
    if (unsupported.length) return { error: `Unsupported fields: ${unsupported.join(", ")}.` };

    const fullName = parseText(body.fullName, "fullName", { required: true });
    if (fullName.error) return fullName;
    const email = parseEmail(body.email, "email", true);
    if (email.error) return email;
    const phone = parsePhone(body.phone, "phone", true);
    if (phone.error) return phone;
    const dateOfBirth = parseDate(body.dateOfBirth, "dateOfBirth", true);
    if (dateOfBirth.error) return dateOfBirth;
    const gender = parseEnum(body.gender, "gender", GENDERS, true);
    if (gender.error) return gender;
    const nationalId = parseText(body.nationalId, "nationalId", { required: true, maxLength: 12 });
    if (nationalId.error) return nationalId;
    const normalizedNationalId = nationalId.value.toUpperCase();
    if (!/^(?:\d{12}|\d{9}[VX])$/.test(normalizedNationalId)) {
        return { error: "nationalId must be 12 digits or 9 digits followed by V or X." };
    }
    const nationality = parseText(body.nationality, "nationality", { required: true, maxLength: 100 });
    if (nationality.error) return nationality;
    const maritalStatus = parseEnum(body.maritalStatus, "maritalStatus", MARITAL_STATUSES, true);
    if (maritalStatus.error) return maritalStatus;
    const personalEmail = parseEmail(body.personalEmail, "personalEmail");
    if (personalEmail.error) return personalEmail;

    const profile = {
        fullName: fullName.value,
        email: email.value,
        phone: phone.value,
        dateOfBirth: dateOfBirth.value,
        gender: gender.value,
        nationalId: normalizedNationalId,
        nationality: nationality.value,
        maritalStatus: maritalStatus.value,
        personalEmail: personalEmail.value
    };
    for (const [field, key, required, maxLength] of [
        ["residentialAddress", "residentialAddress", true, 2000],
        ["city", "city", true, 100],
        ["country", "country", true, 100],
        ["postalCode", "postalCode", true, 16],
        ["alternativePhone", "alternativePhone", false, 30]
    ]) {
        const parsed = field === "alternativePhone"
            ? parsePhone(body[key], field)
            : parseText(body[key], field, { required, maxLength });
        if (parsed.error) return parsed;
        profile[key] = parsed.value;
    }

    const departmentId = parseId(body.departmentId);
    if (!departmentId) return { error: "departmentId must be a positive integer." };
    const positionId = body.positionId === undefined || body.positionId === null || body.positionId === ""
        ? null
        : parseId(body.positionId);
    if (body.positionId !== undefined && body.positionId !== null && body.positionId !== "" && !positionId) {
        return { error: "positionId must be a positive integer or null." };
    }
    const startDate = parseDate(body.startDate, "startDate", true);
    if (startDate.error) return startDate;
    const employmentType = parseEnum(body.employmentType, "employmentType", EMPLOYMENT_TYPES, true);
    if (employmentType.error) return employmentType;
    const managerName = parseText(body.managerName, "managerName", { required: true });
    if (managerName.error) return managerName;
    const workLocation = parseText(body.workLocation, "workLocation", { maxLength: 150 });
    if (workLocation.error) return workLocation;
    const companyName = parseText(body.companyName, "companyName", { maxLength: 150 });
    if (companyName.error) return companyName;

    const contactInput = body.emergencyContact;
    if (!isObject(contactInput)) {
        return { error: "emergencyContact must be a JSON object." };
    }
    const contactAllowed = [
        "contactId",
        "fullName",
        "relationship",
        "phone",
        "email",
        "address",
        "city",
        "alternativePhone"
    ];
    const unsupportedContactFields = Object.keys(contactInput).filter((field) => !contactAllowed.includes(field));
    if (unsupportedContactFields.length) {
        return { error: `Unsupported emergency contact fields: ${unsupportedContactFields.join(", ")}.` };
    }
    const contact = {};
    for (const [field, required, maxLength] of [
        ["fullName", true, 150],
        ["relationship", true, 80],
        ["address", true, 2000],
        ["city", true, 100]
    ]) {
        const parsed = parseText(contactInput[field], `emergencyContact.${field}`, { required, maxLength });
        if (parsed.error) return parsed;
        contact[field] = parsed.value;
    }
    const contactPhone = parsePhone(contactInput.phone, "emergencyContact.phone", true);
    if (contactPhone.error) return contactPhone;
    const contactEmail = parseEmail(contactInput.email, "emergencyContact.email");
    if (contactEmail.error) return contactEmail;
    const alternativePhone = parsePhone(contactInput.alternativePhone, "emergencyContact.alternativePhone");
    if (alternativePhone.error) return alternativePhone;
    contact.phone = contactPhone.value;
    contact.email = contactEmail.value;
    contact.alternativePhone = alternativePhone.value;
    const contactId = contactInput.contactId === undefined ? null : parseId(contactInput.contactId);
    if (contactInput.contactId !== undefined && contactInput.contactId !== null && !contactId) {
        return { error: "emergencyContact.contactId must be a positive integer." };
    }
    contact.contactId = contactId;

    return {
        value: {
            profile,
            employment: {
                departmentId,
                positionId,
                startDate: startDate.value,
                employmentType: employmentType.value,
                employmentStatus: "Active",
                managerName: managerName.value,
                workLocation: workLocation.value,
                companyName: companyName.value
            },
            emergencyContact: contact
        }
    };
}

function profileResponse(employee) {
    const { employmentRecords, emergencyContacts, ...profile } = employee;
    return {
        profile,
        currentEmployment: employmentRecords[0] || null,
        emergencyContact: emergencyContacts[0] || null
    };
}

async function getEmployeeProfile(req, res) {
    const employeeId = parseId(req.params.employeeId);
    if (!employeeId) return res.status(400).json({ error: "A valid employee ID is required." });
    try {
        const employee = await models.employee.findBy({
            where: { employeeId, deletedAt: null },
            select: {
                employeeId: true,
                fullName: true,
                email: true,
                phone: true,
                dateOfBirth: true,
                gender: true,
                nationalId: true,
                nationality: true,
                maritalStatus: true,
                personalEmail: true,
                residentialAddress: true,
                city: true,
                country: true,
                postalCode: true,
                alternativePhone: true,
                isActive: true,
                department: { select: { departmentId: true, name: true } },
                position: { select: { positionId: true, name: true } },
                employmentRecords: {
                    where: { endDate: null },
                    orderBy: { startDate: "desc" },
                    take: 1
                },
                emergencyContacts: { orderBy: { contactId: "asc" }, take: 1 }
            }
        });
        if (!employee) return res.status(404).json({ error: "Employee not found." });
        return res.status(200).json(profileResponse(employee));
    } catch (error) {
        console.error("Unable to retrieve employee profile:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to retrieve employee profile." });
    }
}

async function createEmployee(req, res) {
    const validation = validateEmployeeData(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    if (!process.env.PASSWORD_RESET_URL) {
        return res.status(503).json({ error: "Employee invitation email is not configured." });
    }

    const { profile, employment, emergencyContact } = validation.value;
    const roleName = "Employee";
    const setupToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(setupToken).digest("hex");
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
    let createdEmployeeId;
    let createdUserId;

    try {
        const randomPassword = randomBytes(32).toString("base64url");
        const passwordHash = await hashPassword(randomPassword);
        const employee = await models.withTransaction(async (transaction) => {
            const role = await transaction.role.findBy({ where: { roleName } });
            if (!role) throw new Error("The default Employee role has not been seeded.");
            const user = await transaction.user.create({
                data: {
                    email: profile.email,
                    passwordHash,
                    roles: { create: { roleId: role.roleId } }
                },
                select: { userId: true }
            });
            createdUserId = user.userId;
            const department = await transaction.department.findBy({
                where: { departmentId: employment.departmentId, deletedAt: null },
                select: { departmentId: true, name: true }
            });
            if (!department) {
                const error = new Error("departmentId does not identify an existing department.");
                error.statusCode = 400;
                throw error;
            }
            let position = null;
            if (employment.positionId) {
                position = await transaction.jobPosition.findFirst({
                    where: {
                        positionId: employment.positionId,
                        departmentId: employment.departmentId,
                        deletedAt: null
                    },
                    select: { positionId: true, name: true }
                });
                if (!position) {
                    const error = new Error("positionId must identify a position in the selected department.");
                    error.statusCode = 400;
                    throw error;
                }
            }
            const created = await transaction.employee.create({
                data: {
                    ...profile,
                    userId: user.userId,
                    departmentId: employment.departmentId,
                    positionId: employment.positionId
                }
            });
            createdEmployeeId = created.employeeId;
            await transaction.employmentRecord.create({
                data: {
                    employeeId: created.employeeId,
                    departmentId: department.departmentId,
                    departmentName: department.name,
                    positionId: position?.positionId ?? null,
                    positionName: position?.name ?? null,
                    employmentStatus: employment.employmentStatus,
                    employmentType: employment.employmentType,
                    startDate: employment.startDate,
                    managerName: employment.managerName,
                    workLocation: employment.workLocation,
                    companyName: employment.companyName,
                    createdByUserId: req.auth.userId
                }
            });
            await transaction.emergencyContact.create({
                data: { employeeId: created.employeeId, ...emergencyContact, contactId: undefined }
            });
            await transaction.passwordResetToken.create({
                data: { userId: user.userId, tokenHash, expiresAt }
            });
            await transaction.securityAudit.create({
                data: {
                    userId: req.auth.userId,
                    action: "employee_invited",
                    entityType: "employee",
                    entityId: created.employeeId,
                    details: { email: profile.email }
                }
            });
            return created;
        });

        try {
            await otpDelivery.sendPasswordResetEmail(profile.email, setupToken);
        } catch (deliveryError) {
            await models.withTransaction(async (transaction) => {
                await transaction.passwordResetToken.deleteMany({ where: { userId: createdUserId } });
                await transaction.employmentRecord.deleteMany({ where: { employeeId: createdEmployeeId } });
                await transaction.emergencyContact.deleteMany({ where: { employeeId: createdEmployeeId } });
                await transaction.employee.delete({ where: { employeeId: createdEmployeeId } });
                await transaction.user.delete({ where: { userId: createdUserId } });
                await transaction.securityAudit.create({
                    data: {
                        userId: req.auth.userId,
                        action: "employee_invitation_delivery_failed",
                        entityType: "employee",
                        entityId: createdEmployeeId
                    }
                });
            });
            console.error(
                "Unable to deliver employee setup link:",
                deliveryError && (deliveryError.code || deliveryError.name) || "Unknown error"
            );
            return res.status(503).json({ error: "Unable to deliver the employee setup link. No employee account was created." });
        }

        return res.status(201).json({
            message: "Employee created and setup link sent.",
            employee: {
                employeeId: employee.employeeId,
                fullName: employee.fullName,
                email: employee.email,
                phone: employee.phone
            }
        });
    } catch (error) {
        if (error && error.code === "P2002") {
            return res.status(409).json({ error: "An employee with this email or national ID already exists." });
        }
        if (error && error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error("Unable to create employee:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to create employee." });
    }
}

async function updateEmployeeProfile(req, res) {
    const employeeId = parseId(req.params.employeeId);
    const validation = validateEmployeeData(req.body);
    if (!employeeId) return res.status(400).json({ error: "A valid employee ID is required." });
    if (validation.error) return res.status(400).json({ error: validation.error });
    const { profile, employment, emergencyContact } = validation.value;

    try {
        const updated = await models.withTransaction(async (transaction) => {
            const existing = await transaction.employee.findBy({
                where: { employeeId, deletedAt: null },
                select: {
                    employeeId: true,
                    userId: true,
                    isActive: true,
                    fullName: true,
                    email: true,
                    phone: true,
                    dateOfBirth: true,
                    gender: true,
                    nationalId: true,
                    nationality: true,
                    maritalStatus: true,
                    personalEmail: true,
                    residentialAddress: true,
                    city: true,
                    country: true,
                    postalCode: true,
                    alternativePhone: true
                }
            });
            if (!existing) return null;
            if (!existing.isActive) {
                const error = new Error("Reactivate the employee before editing current employment details.");
                error.statusCode = 409;
                throw error;
            }

            const [department, position, currentEmployment, historicalRecords] = await Promise.all([
                transaction.department.findBy({
                    where: { departmentId: employment.departmentId, deletedAt: null },
                    select: { departmentId: true, name: true }
                }),
                employment.positionId
                    ? transaction.jobPosition.findFirst({
                        where: {
                            positionId: employment.positionId,
                            departmentId: employment.departmentId,
                            deletedAt: null
                        },
                        select: { positionId: true, name: true }
                    })
                    : Promise.resolve(null),
                transaction.employmentRecord.findFirst({
                    where: { employeeId, endDate: null },
                    orderBy: { startDate: "desc" }
                }),
                transaction.employmentRecord.list({
                    where: { employeeId, endDate: { not: null } },
                    select: { endDate: true }
                })
            ]);
            if (!department) {
                const error = new Error("departmentId does not identify an existing department.");
                error.statusCode = 400;
                throw error;
            }
            if (employment.positionId && !position) {
                const error = new Error("positionId must identify a position in the selected department.");
                error.statusCode = 400;
                throw error;
            }
            if (historicalRecords.some((record) => record.endDate >= employment.startDate)) {
                const error = new Error("The current employment start date overlaps a previous employment period.");
                error.statusCode = 409;
                throw error;
            }

            const employee = await transaction.employee.update({
                where: { employeeId },
                data: {
                    ...profile,
                    departmentId: employment.departmentId,
                    positionId: employment.positionId
                }
            });
            const employmentData = {
                departmentId: department.departmentId,
                departmentName: department.name,
                positionId: position?.positionId ?? null,
                positionName: position?.name ?? null,
                employmentStatus: employment.employmentStatus,
                employmentType: employment.employmentType,
                startDate: employment.startDate,
                managerName: employment.managerName,
                workLocation: employment.workLocation,
                companyName: employment.companyName
            };
            const currentRecord = currentEmployment
                ? await transaction.employmentRecord.update({
                    where: { employmentRecordId: currentEmployment.employmentRecordId },
                    data: employmentData
                })
                : await transaction.employmentRecord.create({
                    data: {
                        employeeId,
                        ...employmentData,
                        createdByUserId: req.auth.userId
                    }
                });
            let contact;
            if (emergencyContact.contactId) {
                const matchingContact = await transaction.emergencyContact.findFirst({
                    where: { contactId: emergencyContact.contactId, employeeId },
                    select: { contactId: true }
                });
                if (!matchingContact) {
                    const error = new Error("Emergency contact not found for this employee.");
                    error.statusCode = 404;
                    throw error;
                }
                const { contactId, ...contactValues } = emergencyContact;
                contact = await transaction.emergencyContact.update({
                    where: { contactId },
                    data: contactValues
                });
            } else {
                const contactValues = { ...emergencyContact };
                delete contactValues.contactId;
                const existingContact = await transaction.emergencyContact.findFirst({
                    where: { employeeId },
                    orderBy: { contactId: "asc" },
                    select: { contactId: true }
                });
                contact = existingContact
                    ? await transaction.emergencyContact.update({
                        where: { contactId: existingContact.contactId },
                        data: contactValues
                    })
                    : await transaction.emergencyContact.create({
                        data: { employeeId, ...contactValues }
                    });
            }

            if (existing.userId && existing.email !== profile.email) {
                await transaction.user.update({
                    where: { userId: existing.userId },
                    data: { email: profile.email }
                });
            }
            const changedFields = PROFILE_FIELDS.filter((field) => existing[field] !== profile[field]);
            if (changedFields.length) {
                await transaction.employeeProfileAudit.create({
                    data: {
                        employeeId,
                        actorUserId: req.auth.userId,
                        changedFields,
                        oldValues: Object.fromEntries(changedFields.map((field) => [field, existing[field]])),
                        newValues: Object.fromEntries(changedFields.map((field) => [field, profile[field]]))
                    }
                });
            }
            await transaction.securityAudit.create({
                data: {
                    userId: req.auth.userId,
                    action: "employee_profile_updated",
                    entityType: "employee",
                    entityId: employeeId,
                    details: {
                        changedProfileFields: changedFields,
                        employmentRecordId: currentRecord.employmentRecordId,
                        emergencyContactId: contact.contactId
                    }
                }
            });
            return { employee, currentRecord, contact };
        });
        if (!updated) return res.status(404).json({ error: "Employee not found." });
        return res.status(200).json({
            message: "Employee profile updated successfully.",
            employee: {
                employeeId: updated.employee.employeeId,
                fullName: updated.employee.fullName,
                email: updated.employee.email,
                phone: updated.employee.phone
            },
            currentEmployment: updated.currentRecord,
            emergencyContact: updated.contact
        });
    } catch (error) {
        if (error && error.code === "P2002") {
            return res.status(409).json({ error: "An employee with this email or national ID already exists." });
        }
        if (error && error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error("Unable to update employee profile:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to update employee profile." });
    }
}

module.exports = {
    createEmployee,
    getEmployeeProfile,
    updateEmployeeProfile,
    validateEmployeeData
};

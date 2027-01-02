const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");

process.env.JWT_SECRET = "test-secret-with-at-least-32-characters";

const prisma = require("../src/config/prisma");
const app = require("../src/app");
const {
    createDepartment,
    createEmploymentRecord,
    createPosition,
    deleteDepartment,
    offboardEmployee
} = require("../src/controllers/organizationController");
const { login, verifyOtp, hashOtp } = require("../src/controllers/authController");
const { hashPassword } = require("../src/utils/password");
const { createHash } = require("node:crypto");
const {
    createEmergencyContact,
    uploadDocument
} = require("../src/controllers/employeeRecordsController");
const { SESSION_COOKIE_NAME } = require("../src/config/session");

function createResponse() {
    return {
        statusCode: 200,
        body: null,
        headers: {},
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
        end() {
            this.ended = true;
            return this;
        }
    };
}

function saveMethods(target, names) {
    const original = Object.fromEntries(names.map((name) => [name, target[name]]));
    return () => {
        for (const [name, method] of Object.entries(original)) {
            target[name] = method;
        }
    };
}

test("department creation normalizes names, rejects duplicates, and audits changes", async () => {
    const restoreDepartment = saveMethods(prisma.department, ["findFirst", "create"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    let duplicate = false;
    let created;
    const audits = [];
    prisma.department.findFirst = async () => duplicate ? { departmentId: 1 } : null;
    prisma.department.create = async ({ data }) => {
        created = { departmentId: 4, ...data };
        return created;
    };
    prisma.securityAudit.create = async ({ data }) => audits.push(data);
    prisma.$transaction = async (callback) => callback(prisma);

    try {
        const response = createResponse();
        await createDepartment({ auth: { userId: 9 }, body: { name: "  Finance " } }, response);
        assert.equal(response.statusCode, 201);
        assert.equal(created.name, "Finance");
        assert.deepEqual(audits[0], {
            userId: 9,
            action: "department_created",
            entityType: "department",
            entityId: 4,
            details: { name: "Finance" }
        });

        duplicate = true;
        const duplicateResponse = createResponse();
        await createDepartment({ auth: { userId: 9 }, body: { name: "finance" } }, duplicateResponse);
        assert.equal(duplicateResponse.statusCode, 409);
    } finally {
        restoreDepartment();
        restoreAudit();
        prisma.$transaction = originalTransaction;
    }
});

test("department deletion soft deletes the row and audits the actor and reason", async () => {
    const restoreDepartment = saveMethods(prisma.department, ["findFirst", "update"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    const calls = [];
    prisma.department.findFirst = async () => ({ name: "People" });
    prisma.department.update = async ({ data }) => calls.push({ kind: "department", data });
    prisma.securityAudit.create = async ({ data }) => calls.push({ kind: "audit", data });
    prisma.$transaction = async (callback) => callback(prisma);

    try {
        const response = createResponse();
        await deleteDepartment({
            params: { departmentId: "3" },
            auth: { userId: 8 },
            body: { reason: "Department closed" }
        }, response);
        assert.equal(response.statusCode, 204);
        assert.ok(calls.find((call) => call.kind === "department").data.deletedAt instanceof Date);
        const audit = calls.find((call) => call.kind === "audit").data;
        assert.equal(audit.userId, 8);
        assert.equal(audit.action, "department_deleted");
        assert.equal(audit.entityId, 3);
        assert.equal(audit.details.name, "People");
        assert.equal(audit.details.reason, "Department closed");
        assert.equal(typeof audit.details.deletedAt, "string");
    } finally {
        restoreDepartment();
        restoreAudit();
        prisma.$transaction = originalTransaction;
    }
});

test("position creation rejects a missing department before writing", async () => {
    const restoreDepartment = saveMethods(prisma.department, ["findFirst"]);
    const restorePosition = saveMethods(prisma.jobPosition, ["create"]);
    prisma.department.findFirst = async () => null;
    prisma.jobPosition.create = async () => {
        assert.fail("Position must not be written for a missing department.");
    };

    try {
        const response = createResponse();
        await createPosition({
            auth: { userId: 8 },
            body: { name: "Analyst", departmentId: 999 }
        }, response);
        assert.equal(response.statusCode, 400);
        assert.match(response.body.error, /existing department/);
    } finally {
        restoreDepartment();
        restorePosition();
    }
});

test("employment-history creation rejects inclusive date overlaps", async () => {
    const originalTransaction = prisma.$transaction;
    const originalRaw = prisma.$executeRaw;
    const restoreEmployee = saveMethods(prisma.employee, ["findUnique"]);
    const restoreDepartment = saveMethods(prisma.department, ["findUnique"]);
    const restorePosition = saveMethods(prisma.jobPosition, ["findFirst"]);
    const restoreHistory = saveMethods(prisma.employmentRecord, ["findMany", "create", "update"]);
    const priorPeriod = {
        employmentRecordId: 12,
        startDate: new Date("2025-01-01T00:00:00.000Z"),
        endDate: new Date("2025-03-10T00:00:00.000Z"),
        employmentStatus: "Active"
    };
    let createCalled = false;
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.$executeRaw = async () => 1;
    prisma.employee.findUnique = async () => ({ employeeId: 2, isActive: true });
    prisma.department.findUnique = async () => ({ departmentId: 3, name: "Finance" });
    prisma.jobPosition.findFirst = async () => ({ positionId: 4 });
    prisma.employmentRecord.findMany = async () => [priorPeriod];
    prisma.employmentRecord.create = async () => { createCalled = true; };
    prisma.employmentRecord.update = async () => { createCalled = true; };

    try {
        const response = createResponse();
        await createEmploymentRecord({
            params: { employeeId: "2" },
            auth: { userId: 8 },
            body: {
                startDate: "2025-03-10",
                departmentId: 3,
                positionId: 4
            }
        }, response);
        assert.equal(response.statusCode, 409);
        assert.match(response.body.error, /cannot overlap/);
        assert.equal(createCalled, false);
    } finally {
        prisma.$transaction = originalTransaction;
        prisma.$executeRaw = originalRaw;
        restoreEmployee();
        restoreDepartment();
        restorePosition();
        restoreHistory();
    }
});

test("employment transfers close the previous inclusive period and retain the new assignment", async () => {
    const originalTransaction = prisma.$transaction;
    const originalRaw = prisma.$executeRaw;
    const restoreEmployee = saveMethods(prisma.employee, ["findUnique", "update"]);
    const restoreDepartment = saveMethods(prisma.department, ["findUnique"]);
    const restorePosition = saveMethods(prisma.jobPosition, ["findFirst"]);
    const restoreHistory = saveMethods(prisma.employmentRecord, ["findMany", "create", "update"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const previous = {
        employmentRecordId: 12,
        startDate: new Date("2026-01-01T00:00:00.000Z"),
        endDate: null,
        employmentStatus: "Active"
    };
    const calls = [];
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.$executeRaw = async () => 1;
    prisma.employee.findUnique = async () => ({ employeeId: 2, isActive: true });
    prisma.employee.update = async ({ data }) => calls.push({ kind: "employee", data });
    prisma.department.findUnique = async () => ({ departmentId: 3, name: "Finance" });
    prisma.jobPosition.findFirst = async () => ({ positionId: 4, name: "Analyst" });
    prisma.employmentRecord.findMany = async () => [previous];
    prisma.employmentRecord.update = async ({ data }) => calls.push({ kind: "previous", data });
    prisma.employmentRecord.create = async ({ data }) => ({
        employmentRecordId: 13,
        ...data,
        department: { departmentId: 3, name: "Finance" },
        position: { positionId: 4, name: "Analyst" }
    });
    prisma.securityAudit.create = async ({ data }) => calls.push({ kind: "audit", data });

    try {
        const response = createResponse();
        await createEmploymentRecord({
            params: { employeeId: "2" },
            auth: { userId: 8 },
            body: {
                startDate: "2026-03-15",
                departmentId: 3,
                positionId: 4,
                employmentStatus: "Active"
            }
        }, response);
        assert.equal(response.statusCode, 201);
        assert.equal(
            calls.find((call) => call.kind === "previous").data.endDate.toISOString().slice(0, 10),
            "2026-03-14"
        );
        assert.deepEqual(calls.find((call) => call.kind === "employee").data, {
            departmentId: 3,
            positionId: 4
        });
        assert.equal(response.body.employmentRecord.departmentName, "Finance");
        assert.equal(response.body.employmentRecord.positionName, "Analyst");
        assert.equal(response.body.employmentRecord.employmentRecordId, 13);
        assert.equal(calls.find((call) => call.kind === "audit").data.action, "employment_record_created");
    } finally {
        prisma.$transaction = originalTransaction;
        prisma.$executeRaw = originalRaw;
        restoreEmployee();
        restoreDepartment();
        restorePosition();
        restoreHistory();
        restoreAudit();
    }
});

test("offboarding deactivates the employee, revokes sessions, and writes an audit event", async () => {
    const originalTransaction = prisma.$transaction;
    const originalRaw = prisma.$executeRaw;
    const restoreEmployee = saveMethods(prisma.employee, ["findUnique", "update"]);
    const restoreHistory = saveMethods(prisma.employmentRecord, ["findFirst", "update"]);
    const restoreSession = saveMethods(prisma.session, ["deleteMany"]);
    const restoreChallenge = saveMethods(prisma.otpChallenge, ["updateMany"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const calls = [];
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.$executeRaw = async () => 1;
    prisma.employee.findUnique = async () => ({ employeeId: 2, userId: 7, isActive: true });
    prisma.employee.update = async ({ data }) => calls.push({ kind: "employee", data });
    prisma.employmentRecord.findFirst = async () => ({
        employmentRecordId: 12,
        startDate: new Date("2020-01-01T00:00:00.000Z")
    });
    prisma.employmentRecord.update = async ({ data }) => calls.push({ kind: "history", data });
    prisma.session.deleteMany = async ({ where }) => calls.push({ kind: "sessions", where });
    prisma.otpChallenge.updateMany = async ({ where }) => calls.push({ kind: "otp", where });
    prisma.securityAudit.create = async ({ data }) => calls.push({ kind: "audit", data });

    try {
        const effectiveDate = new Date().toISOString().slice(0, 10);
        const response = createResponse();
        await offboardEmployee({
            params: { employeeId: "2" },
            auth: { userId: 8 },
            body: { effectiveDate }
        }, response);
        assert.equal(response.statusCode, 200);
        assert.equal(calls.find((call) => call.kind === "employee").data.isActive, false);
        assert.deepEqual(calls.find((call) => call.kind === "sessions").where, { userId: 7 });
        assert.deepEqual(calls.find((call) => call.kind === "otp").where, {
            userId: 7,
            consumedAt: null
        });
        assert.equal(calls.find((call) => call.kind === "history").data.employmentStatus, "Terminated");
        assert.equal(calls.find((call) => call.kind === "audit").data.action, "employee_offboarded");
    } finally {
        prisma.$transaction = originalTransaction;
        prisma.$executeRaw = originalRaw;
        restoreEmployee();
        restoreHistory();
        restoreSession();
        restoreChallenge();
        restoreAudit();
    }
});

test("emergency contacts are persisted and audited", async () => {
    const originalTransaction = prisma.$transaction;
    const restoreContacts = saveMethods(prisma.emergencyContact, ["create"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const calls = [];
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.emergencyContact.create = async ({ data }) => ({ contactId: 5, ...data });
    prisma.securityAudit.create = async ({ data }) => calls.push(data);

    try {
        const response = createResponse();
        await createEmergencyContact({
            params: { employeeId: "2" },
            auth: { userId: 8 },
            body: {
                fullName: "Taylor Contact",
                relationship: "Sibling",
                phone: "+15550100111",
                email: "taylor@example.com"
            }
        }, response);
        assert.equal(response.statusCode, 201);
        assert.equal(response.body.emergencyContact.phone, "+15550100111");
        assert.equal(calls[0].action, "emergency_contact_created");
        assert.deepEqual(calls[0].details, { employeeId: 2 });
    } finally {
        prisma.$transaction = originalTransaction;
        restoreContacts();
        restoreAudit();
    }
});

test("document upload rejects bytes that do not match an allowed declared type", async () => {
    const response = createResponse();
    const request = {
        params: { employeeId: "2" },
        auth: { userId: 8 },
        get(name) {
            return name.toLowerCase() === "content-type" ? "image/png" : "portrait.png";
        },
        async *[Symbol.asyncIterator]() {
            yield Buffer.from("%PDF-1.7 not a PNG");
        }
    };

    await uploadDocument(request, response);
    assert.equal(response.statusCode, 400);
    assert.match(response.body.error, /do not match/);
});

test("department APIs deny employee roles and permit HR officers", async () => {
    const restoreSession = saveMethods(prisma.session, ["findUnique"]);
    const restoreRoles = saveMethods(prisma.userRole, ["findFirst"]);
    const restoreDepartments = saveMethods(prisma.department, ["findMany"]);
    const activeRole = { value: "Employee" };
    prisma.session.findUnique = async () => ({
        userId: 7,
        expiresAt: new Date(Date.now() + 60_000)
    });
    prisma.userRole.findFirst = async ({ where }) => (
        where.role.roleName.in.includes(activeRole.value) ? { userId: 7 } : null
    );
    prisma.department.findMany = async () => [];
    const server = app.listen(0, "127.0.0.1");

    try {
        await once(server, "listening");
        const url = `http://127.0.0.1:${server.address().port}/api/departments`;
        const denied = await fetch(url, {
            headers: { Cookie: `${SESSION_COOKIE_NAME}=active-session` }
        });
        assert.equal(denied.status, 403);

        activeRole.value = "HR Officer";
        const allowed = await fetch(url, {
            headers: { Cookie: `${SESSION_COOKIE_NAME}=active-session` }
        });
        assert.equal(allowed.status, 200);
        assert.deepEqual(await allowed.json(), { departments: [] });

        const offboardUrl = new URL("/api/employees/2/offboard", url).toString();
        const offboardRequest = () => fetch(offboardUrl, {
            method: "POST",
            headers: {
                Cookie: `${SESSION_COOKIE_NAME}=active-session`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ unexpected: true })
        });
        const officerCannotOffboard = await offboardRequest();
        assert.equal(officerCannotOffboard.status, 403);
        activeRole.value = "HR Manager";
        const managerCanReachOffboarding = await offboardRequest();
        assert.equal(managerCanReachOffboarding.status, 400);
    } finally {
        await new Promise((resolve) => server.close(resolve));
        restoreSession();
        restoreRoles();
        restoreDepartments();
    }
});

test("inactive employee accounts cannot request login verification codes", async () => {
    const restoreUser = saveMethods(prisma.user, ["findUnique", "update"]);
    const restoreChallenges = saveMethods(prisma.otpChallenge, ["create"]);
    const passwordHash = await hashPassword("valid-password");
    let challengeCreated = false;
    prisma.user.findUnique = async () => ({
        userId: 7,
        email: "former@example.com",
        passwordHash,
        loginFailedAttempts: 0,
        loginLockedUntil: null,
        employee: { employeeId: 2, phone: "+15550100100", isActive: false }
    });
    prisma.user.update = async () => ({ loginFailedAttempts: 1 });
    prisma.otpChallenge.create = async () => { challengeCreated = true; };

    try {
        const response = createResponse();
        await login({
            body: { email: "former@example.com", password: "valid-password" }
        }, response);
        assert.equal(response.statusCode, 401);
        assert.equal(challengeCreated, false);
    } finally {
        restoreUser();
        restoreChallenges();
    }
});

test("pending login OTP cannot establish a session after employee deactivation", async () => {
    const originalTransaction = prisma.$transaction;
    const restoreChallenge = saveMethods(prisma.otpChallenge, ["findUnique", "updateMany"]);
    const restoreEmployee = saveMethods(prisma.employee, ["findUnique"]);
    const restoreSession = saveMethods(prisma.session, ["create"]);
    const challengeId = "c".repeat(64);
    const challengeHash = createHash("sha256").update(challengeId).digest("hex");
    prisma.otpChallenge.findUnique = async () => ({
        challengeHash,
        userId: 7,
        emailOtpHash: hashOtp(challengeHash, "email", "123456"),
        smsOtpHash: hashOtp(challengeHash, "sms", "654321"),
        attempts: 0,
        expiresAt: new Date(Date.now() + 60_000),
        consumedAt: null
    });
    prisma.employee.findUnique = async () => ({ isActive: false });
    prisma.otpChallenge.updateMany = async () => {
        assert.fail("Inactive employee challenge should not be consumed.");
    };
    prisma.session.create = async () => {
        assert.fail("Inactive employee must not receive a session.");
    };
    prisma.$transaction = async (callback) => callback(prisma);

    try {
        const response = createResponse();
        await verifyOtp({
            body: { challengeId, emailOtp: "123456", smsOtp: "654321" }
        }, response);
        assert.equal(response.statusCode, 401);
    } finally {
        prisma.$transaction = originalTransaction;
        restoreChallenge();
        restoreEmployee();
        restoreSession();
    }
});

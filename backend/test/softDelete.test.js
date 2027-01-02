const test = require("node:test");
const assert = require("node:assert/strict");

const prisma = require("../src/config/prisma");
const { deleteEmployee } = require("../src/controllers/employeeController");
const {
    deleteDepartment,
    deletePosition
} = require("../src/controllers/organizationController");

function createResponse() {
    return {
        statusCode: 200,
        body: null,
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

test("employee deletion soft deletes, disables access, and records the actor and reason", async () => {
    const restoreEmployee = saveMethods(prisma.employee, ["findFirst", "update"]);
    const restoreSession = saveMethods(prisma.session, ["deleteMany"]);
    const restoreChallenge = saveMethods(prisma.otpChallenge, ["updateMany"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    const calls = [];
    prisma.employee.findFirst = async () => ({
        employeeId: 7,
        userId: 12,
        fullName: "Example Employee",
        email: "employee@example.invalid"
    });
    prisma.employee.update = async ({ data }) => calls.push({ kind: "employee", data });
    prisma.session.deleteMany = async ({ where }) => calls.push({ kind: "sessions", where });
    prisma.otpChallenge.updateMany = async ({ where, data }) => calls.push({ kind: "otp", where, data });
    prisma.securityAudit.create = async ({ data }) => calls.push({ kind: "audit", data });
    prisma.$transaction = async (callback) => callback(prisma);

    try {
        const response = createResponse();
        await deleteEmployee({
            params: { employeeId: "7" },
            auth: { userId: 3 },
            body: { reason: "Duplicate employee record" }
        }, response);

        assert.equal(response.statusCode, 204);
        assert.equal(response.ended, true);
        const employeeUpdate = calls.find((call) => call.kind === "employee").data;
        assert.equal(employeeUpdate.isActive, false);
        assert.ok(employeeUpdate.deletedAt instanceof Date);
        assert.deepEqual(calls.find((call) => call.kind === "sessions").where, { userId: 12 });
        assert.deepEqual(calls.find((call) => call.kind === "otp").where, {
            userId: 12,
            consumedAt: null
        });
        const audit = calls.find((call) => call.kind === "audit").data;
        assert.equal(audit.userId, 3);
        assert.equal(audit.action, "employee_deleted");
        assert.equal(audit.entityType, "employee");
        assert.equal(audit.entityId, 7);
        assert.equal(audit.details.name, "Example Employee");
        assert.equal(audit.details.email, "employee@example.invalid");
        assert.equal(audit.details.reason, "Duplicate employee record");
        assert.equal(typeof audit.details.deletedAt, "string");
    } finally {
        restoreEmployee();
        restoreSession();
        restoreChallenge();
        restoreAudit();
        prisma.$transaction = originalTransaction;
    }
});

test("employee deletion requires a non-empty reason", async () => {
    const originalTransaction = prisma.$transaction;
    let transactionCalled = false;
    prisma.$transaction = async () => {
        transactionCalled = true;
    };

    try {
        const response = createResponse();
        await deleteEmployee({
            params: { employeeId: "7" },
            auth: { userId: 3 },
            body: { reason: "  " }
        }, response);

        assert.equal(response.statusCode, 400);
        assert.match(response.body.error, /reason is required/);
        assert.equal(transactionCalled, false);
    } finally {
        prisma.$transaction = originalTransaction;
    }
});

test("department deletion soft deletes the row and stores its reason in the audit log", async () => {
    const restoreDepartment = saveMethods(prisma.department, ["findFirst", "update"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    const calls = [];
    prisma.department.findFirst = async () => ({ name: "Finance" });
    prisma.department.update = async ({ data }) => calls.push({ kind: "department", data });
    prisma.securityAudit.create = async ({ data }) => calls.push({ kind: "audit", data });
    prisma.$transaction = async (callback) => callback(prisma);

    try {
        const response = createResponse();
        await deleteDepartment({
            params: { departmentId: "4" },
            auth: { userId: 3 },
            body: { reason: "Department closed" }
        }, response);
        assert.equal(response.statusCode, 204);
        assert.ok(calls.find((call) => call.kind === "department").data.deletedAt instanceof Date);
        const audit = calls.find((call) => call.kind === "audit").data;
        assert.equal(audit.userId, 3);
        assert.equal(audit.entityId, 4);
        assert.equal(audit.details.reason, "Department closed");
        assert.equal(typeof audit.details.deletedAt, "string");
    } finally {
        restoreDepartment();
        restoreAudit();
        prisma.$transaction = originalTransaction;
    }
});

test("position deletion soft deletes the row and stores its reason in the audit log", async () => {
    const restorePosition = saveMethods(prisma.jobPosition, ["findFirst", "update"]);
    const restoreAudit = saveMethods(prisma.securityAudit, ["create"]);
    const originalTransaction = prisma.$transaction;
    const calls = [];
    prisma.jobPosition.findFirst = async () => ({ name: "Analyst", departmentId: 4 });
    prisma.jobPosition.update = async ({ data }) => calls.push({ kind: "position", data });
    prisma.securityAudit.create = async ({ data }) => calls.push({ kind: "audit", data });
    prisma.$transaction = async (callback) => callback(prisma);

    try {
        const response = createResponse();
        await deletePosition({
            params: { positionId: "9" },
            auth: { userId: 3 },
            body: { reason: "Role no longer required" }
        }, response);
        assert.equal(response.statusCode, 204);
        assert.ok(calls.find((call) => call.kind === "position").data.deletedAt instanceof Date);
        const audit = calls.find((call) => call.kind === "audit").data;
        assert.equal(audit.userId, 3);
        assert.equal(audit.entityId, 9);
        assert.equal(audit.details.reason, "Role no longer required");
        assert.equal(typeof audit.details.deletedAt, "string");
    } finally {
        restorePosition();
        restoreAudit();
        prisma.$transaction = originalTransaction;
    }
});

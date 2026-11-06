const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

const jwtSecret = "role-audit-test-secret-with-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const prismaModule = require(prismaModulePath);
const originalPrisma = prismaModule;

const state = {
    assignments: [],
    audits: [],
    failAuditInsert: false,
    failSerialization: false,
    sessions: new Map(),
    actorRoles: new Map(),
    transactionOptions: []
};

const roles = new Map([
    [1, { roleId: 1, roleName: "HR Manager" }],
    [2, { roleId: 2, roleName: "Recruiter" }],
    [3, { roleId: 3, roleName: "System Admin" }]
]);

const getAssignmentIndex = (assignments, userId, roleId) =>
    assignments.findIndex((assignment) =>
        assignment.userId === userId && assignment.roleId === roleId
    );

const makeTransactionClient = (transactionState) => ({
    user: {
        async findUnique({ where }) {
            return where.userId === 10 ? { userId: 10 } : null;
        }
    },
    role: {
        async findUnique({ where }) {
            return roles.get(where.roleId) || null;
        }
    },
    userRole: {
        async findUnique({ where, include }) {
            const { userId, roleId } = where.userId_roleId;
            const index = getAssignmentIndex(
                transactionState.assignments,
                userId,
                roleId
            );
            if (index < 0) {
                return null;
            }

            const assignment = transactionState.assignments[index];
            return include && include.role
                ? { ...assignment, role: roles.get(roleId) }
                : assignment;
        },
        async create({ data }) {
            const assignment = { ...data, assignedAt: new Date() };
            transactionState.assignments.push(assignment);
            return assignment;
        },
        async delete({ where }) {
            const { userId, roleId } = where.userId_roleId;
            const index = getAssignmentIndex(
                transactionState.assignments,
                userId,
                roleId
            );
            if (index < 0) {
                throw new Error("Assignment does not exist");
            }
            return transactionState.assignments.splice(index, 1)[0];
        },
        async count({ where }) {
            return transactionState.assignments.filter(
                (assignment) => assignment.roleId === where.roleId
            ).length;
        }
    },
    roleChangeAudit: {
        async create({ data }) {
            if (state.failAuditInsert) {
                throw new Error("Simulated audit storage failure");
            }
            const audit = { ...data, changedAt: new Date() };
            transactionState.audits.push(audit);
            return audit;
        }
    }
});

const prisma = {
    session: {
        async findUnique({ where }) {
            return state.sessions.get(where.sessionHash) || null;
        }
    },
    userRole: {
        async findFirst({ where }) {
            const roleName = state.actorRoles.get(where.userId);
            return where.role.roleName.in.includes(roleName)
                ? { userId: where.userId }
                : null;
        }
    },
    async $transaction(callback, options) {
        state.transactionOptions.push(options);
        const transactionState = {
            assignments: structuredClone(state.assignments),
            audits: structuredClone(state.audits)
        };
        const result = await callback(makeTransactionClient(transactionState));
        if (state.failSerialization) {
            const error = new Error("Simulated serialization conflict");
            error.code = "P2034";
            throw error;
        }
        state.assignments = transactionState.assignments;
        state.audits = transactionState.audits;
        return result;
    }
};

require.cache[prismaModulePath].exports = prisma;
delete require.cache[require.resolve("../src/controllers/roleController")];
delete require.cache[require.resolve("../src/routes/roleRoutes")];
const roleRoutes = require("../src/routes/roleRoutes");

const app = express();
app.use(express.json());
app.use("/api/v1", roleRoutes);

let server;
let baseUrl;

before(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    if (server) {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
    require.cache[prismaModulePath].exports = originalPrisma;
});

beforeEach(() => {
    state.assignments = [];
    state.audits = [];
    state.failAuditInsert = false;
    state.failSerialization = false;
    state.sessions = new Map();
    state.actorRoles = new Map();
    state.transactionOptions = [];
});

const sendRoleChange = (method, path, body, identity = "system-admin") => {
    const headers = {};
    if (identity === "system-admin") {
        headers.authorization = `Bearer ${createToken(99, "System Admin")}`;
    } else if (identity === "non-admin") {
        headers.authorization = `Bearer ${createToken(98, "HR Manager")}`;
    }
    if (body) {
        headers["content-type"] = "application/json";
    }
    return fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined
    });
};

const createToken = (userId, roleName) => {
    const sessionHash = userId.toString(16).padStart(64, "0");
    state.sessions.set(sessionHash, {
        userId,
        expiresAt: new Date(Date.now() + 60_000)
    });
    state.actorRoles.set(userId, roleName);
    return jwt.sign(
        { sub: String(userId), sid: sessionHash },
        jwtSecret,
        { algorithm: "HS256", expiresIn: 60 }
    );
};

test("assignment audit records actor, target, action, new role, and timestamp", async () => {
    const response = await sendRoleChange(
        "POST",
        "/api/v1/users/10/roles",
        { roleId: 2, userId: 99 }
    );

    assert.equal(response.status, 201);
    assert.deepEqual(state.audits, [{
        actorUserId: 99,
        targetUserId: 10,
        action: "ASSIGN",
        oldRoleId: null,
        oldRoleName: null,
        newRoleId: 2,
        newRoleName: "Recruiter",
        changedAt: state.audits[0].changedAt
    }]);
    assert.ok(state.audits[0].changedAt instanceof Date);
    assert.deepEqual(state.assignments.map(({ userId, roleId }) => ({
        userId,
        roleId
    })), [{ userId: 10, roleId: 2 }]);
    assert.deepEqual(state.transactionOptions[0], {
        isolationLevel: "Serializable"
    });
});

test("update audit records both old and new role details", async () => {
    state.assignments = [{ userId: 10, roleId: 1 }];

    const response = await sendRoleChange(
        "PUT",
        "/api/v1/users/10/roles/1",
        { newRoleId: 2 }
    );

    assert.equal(response.status, 200);
    assert.equal(state.audits.length, 1);
    assert.equal(state.audits[0].actorUserId, 99);
    assert.equal(state.audits[0].targetUserId, 10);
    assert.equal(state.audits[0].action, "UPDATE");
    assert.equal(state.audits[0].oldRoleId, 1);
    assert.equal(state.audits[0].oldRoleName, "HR Manager");
    assert.equal(state.audits[0].newRoleId, 2);
    assert.equal(state.audits[0].newRoleName, "Recruiter");
    assert.ok(state.audits[0].changedAt instanceof Date);
    assert.deepEqual(state.assignments.map(({ userId, roleId }) => ({
        userId,
        roleId
    })), [{ userId: 10, roleId: 2 }]);
});

test("removal audit records previous role and empty new role details", async () => {
    state.assignments = [{ userId: 10, roleId: 1 }];

    const response = await sendRoleChange(
        "DELETE",
        "/api/v1/users/10/roles/1"
    );

    assert.equal(response.status, 200);
    assert.equal(state.audits.length, 1);
    assert.equal(state.audits[0].actorUserId, 99);
    assert.equal(state.audits[0].targetUserId, 10);
    assert.equal(state.audits[0].action, "REMOVE");
    assert.equal(state.audits[0].oldRoleId, 1);
    assert.equal(state.audits[0].oldRoleName, "HR Manager");
    assert.equal(state.audits[0].newRoleId, null);
    assert.equal(state.audits[0].newRoleName, null);
    assert.ok(state.audits[0].changedAt instanceof Date);
    assert.deepEqual(state.assignments, []);
});

test("assignment rolls back when writing its audit record fails", async () => {
    state.failAuditInsert = true;

    const response = await sendRoleChange(
        "POST",
        "/api/v1/users/10/roles",
        { roleId: 2 }
    );

    assert.equal(response.status, 500);
    assert.deepEqual(state.assignments, []);
    assert.deepEqual(state.audits, []);
});

test("update rolls back when writing its audit record fails", async () => {
    state.assignments = [{ userId: 10, roleId: 1 }];
    state.failAuditInsert = true;

    const response = await sendRoleChange(
        "PUT",
        "/api/v1/users/10/roles/1",
        { newRoleId: 2 }
    );

    assert.equal(response.status, 500);
    assert.deepEqual(state.assignments, [{ userId: 10, roleId: 1 }]);
    assert.deepEqual(state.audits, []);
});

test("removal rolls back when writing its audit record fails", async () => {
    state.assignments = [{ userId: 10, roleId: 1 }];
    state.failAuditInsert = true;

    const response = await sendRoleChange(
        "DELETE",
        "/api/v1/users/10/roles/1"
    );

    assert.equal(response.status, 500);
    assert.deepEqual(state.assignments, [{ userId: 10, roleId: 1 }]);
    assert.deepEqual(state.audits, []);
});



test("rejects role assignment when user does not exist", async () => {
    const response = await sendRoleChange(
        "POST",
        "/api/v1/users/11/roles",
        { roleId: 2 }
    );

    assert.equal(response.status, 404);

    const result = await response.json();
    assert.equal(result.error.code, "USER_NOT_FOUND");

    assert.deepEqual(state.assignments, []);
    assert.deepEqual(state.audits, []);
});

test("rejects role assignment when role does not exist", async () => {
    const response = await sendRoleChange(
        "POST",
        "/api/v1/users/10/roles",
        { roleId: 99 }
    );

    assert.equal(response.status, 404);

    const result = await response.json();
    assert.equal(result.error.code, "ROLE_NOT_FOUND");

    assert.deepEqual(state.assignments, []);
    assert.deepEqual(state.audits, []);
});

test("rejects duplicate role assignment", async () => {
    state.assignments = [{ userId: 10, roleId: 2 }];

    const response = await sendRoleChange(
        "POST",
        "/api/v1/users/10/roles",
        { roleId: 2 }
    );

    assert.equal(response.status, 409);

    const result = await response.json();
    assert.equal(result.error.code, "ROLE_ALREADY_ASSIGNED");

    assert.equal(state.assignments.length, 1);
    assert.deepEqual(state.audits, []);
});

test("prevents removal of the last assigned System Admin", async () => {
    state.assignments = [{ userId: 10, roleId: 3 }];

    const response = await sendRoleChange(
        "DELETE",
        "/api/v1/users/10/roles/3"
    );
    const result = await response.json();

    assert.equal(response.status, 409);
    assert.equal(result.error.code, "LAST_SYSTEM_ADMIN");
    assert.deepEqual(state.assignments, [{ userId: 10, roleId: 3 }]);
    assert.deepEqual(state.audits, []);
});

test("rolls back role changes and returns a conflict on serialization failure", async () => {
    state.failSerialization = true;

    const response = await sendRoleChange(
        "POST",
        "/api/v1/users/10/roles",
        { roleId: 2 }
    );
    const result = await response.json();

    assert.equal(response.status, 409);
    assert.equal(result.error.code, "ROLE_CHANGE_CONFLICT");
    assert.deepEqual(state.assignments, []);
    assert.deepEqual(state.audits, []);
});

test("rejects updating a role to the same role", async () => {
    const response = await sendRoleChange(
        "PUT",
        "/api/v1/users/10/roles/1",
        { newRoleId: 1 }
    );

    assert.equal(response.status, 400);

    const result = await response.json();
    assert.equal(result.error.code, "UNCHANGED_ROLE");

    assert.deepEqual(state.audits, []);
});

for (const [method, path, body] of [
    ["POST", "/api/v1/users/10/roles", { roleId: 2 }],
    ["PUT", "/api/v1/users/10/roles/1", { newRoleId: 2 }],
    ["DELETE", "/api/v1/users/10/roles/1", undefined]
]) {
    for (const [identity, status, code] of [
        [null, 401, null],
        ["non-admin", 403, null]
    ]) {
        test(`${identity || "unauthenticated"} ${method} request cannot create an audit record`, async () => {
            const response = await sendRoleChange(method, path, body, identity);

            assert.equal(response.status, status);
            const result = await response.json();
            if (code) {
                assert.equal(result.error.code, code);
            } else {
                assert.ok(result.error);
            }
            assert.deepEqual(state.assignments, []);
            assert.deepEqual(state.audits, []);
        });
    }
}

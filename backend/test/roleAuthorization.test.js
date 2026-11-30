
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

const jwtSecret = "role-test-secret-with-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);
const users = new Map();

const queryResults = {
    roles: [{ roleId: 1, roleName: "HR Manager" }],
    users: [{
        userId: 10,
        email: "user@example.test",
        userRoles: [{
            role: { roleId: 1, roleName: "HR Manager", description: null }
        }]
    }],
    userRoles: [{
        userId: 10,
        roleId: 1,
        role: { roleId: 1, roleName: "HR Manager" }
    }]
};
let userListQuery;

let duplicateRoleAssignment = false;
let successfulRoleUpdate = false;

const transactionMock = {
    user: {
        async findUnique({ where }) {
            return where.userId === 10 || where.userId === 7
                ? { userId: where.userId }
                : null;
        }
    },
   role: {
    async findUnique({ where }) {
        if (where.roleId === 1) {
            return { roleId: 1, roleName: "HR Manager" };
        }

        if (where.roleId === 2) {
            return { roleId: 2, roleName: "Employee" };
        }

        if (where.roleId === 3) {
            return { roleId: 3, roleName: "System Admin" };
        }

        return null;
    }
},
   userRole: {
    async findUnique({ where }) {
        const roleId = where.userId_roleId.roleId;

        if (duplicateRoleAssignment && (roleId === 1 || roleId === 2)) {
            return { userId: 10, roleId };
        }

        if (successfulRoleUpdate && roleId === 1) {
            return { userId: 10, roleId: 1 };
        }

        return null;
    },

    async delete({ where }) {
        return {
            userId: where.userId_roleId.userId,
            roleId: where.userId_roleId.roleId
        };
    },

    async create({ data }) {
        return {
            ...data,
            role: { roleId: 2, roleName: "Employee" }
        };
    },
    async count() {
        return 2;
    }
    },

    roleChangeAudit: {
        async create({ data }) {
            return { auditId: 1, ...data };
        }
    }
};

const prismaMock = {
    user: {
        async findUnique({ where }) {
            return where.userId === 7 || where.userId === 10
                ? { userId: where.userId }
                : null;
        },
        async findMany(query) {
            userListQuery = query;
            return queryResults.users;
        },
        async count() {
            return queryResults.users.length;
        }
    },
    role: {
        async findMany() {
            return queryResults.roles;
        }
    },
    session: {
        async findUnique({ where }) {
            return users.get(where.sessionHash) || null;
        }
    },
    userRole: {
        async findMany({ where }) {
            return queryResults.userRoles.filter(
                (assignment) => assignment.userId === where.userId
            );
        },
        async findFirst({ where }) {
            return where.role.roleName.in.includes(users.getRoleName(where.userId))
                ? { userId: where.userId }
                : null;
        }
    },
    async $transaction(callback) {
        return callback(transactionMock);
    }
};

const roleNames = new Map();
users.getRoleName = (userId) => roleNames.get(userId);

require.cache[prismaModulePath].exports = prismaMock;
delete require.cache[require.resolve("../src/controllers/roleController")];
delete require.cache[require.resolve("../src/routes/roleRoutes")];

const roleRoutes = require("../src/routes/roleRoutes");
const { isSystemAdmin } = require("../src/middleware/roleMiddleware");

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

const invokeMiddleware = (user) => {
    let statusCode;
    let responseBody;
    let nextCalled = false;

    const req = { user };

    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(body) {
            responseBody = body;
            return this;
        }
    };

    isSystemAdmin(req, res, () => {
        nextCalled = true;
    });

    return { statusCode, responseBody, nextCalled };
};

const createToken = (userId, roleName) => {
    const sessionHash = userId.toString(16).padStart(64, "0");

    users.set(sessionHash, {
        userId,
        expiresAt: new Date(Date.now() + 60_000)
    });

    roleNames.set(userId, roleName);

    return jwt.sign(
        { sub: String(userId), sid: sessionHash },
        jwtSecret,
        { algorithm: "HS256", expiresIn: 60 }
    );
};

test("rejects requests without an authenticated user", () => {
    const result = invokeMiddleware(undefined);

    assert.equal(result.statusCode, 401);
    assert.equal(result.responseBody.error.code, "UNAUTHENTICATED");
    assert.equal(result.nextCalled, false);
});

test("rejects authenticated users without the System Admin role", () => {
    const result = invokeMiddleware({
        userId: 7,
        userRoles: [{ role: { roleName: "HR Manager" } }]
    });

    assert.equal(result.statusCode, 403);
    assert.equal(result.responseBody.error.code, "FORBIDDEN");
    assert.equal(result.nextCalled, false);
});

test("accepts the seeded System Admin role through many-to-many user roles", () => {
    const result = invokeMiddleware({
        userId: 7,
        userRoles: [{ role: { roleName: "System Admin" } }]
    });

    assert.equal(result.nextCalled, true);
    assert.equal(result.statusCode, undefined);
});

test("accepts the existing SYSTEM_ADMIN role claim format", () => {
    const result = invokeMiddleware({
        userId: 7,
        role: "SYSTEM_ADMIN"
    });

    assert.equal(result.nextCalled, true);
});

const roleChangeRoutes = [
    ["POST", "/api/v1/users/10/roles", { roleId: 2 }, "/api/v1/users/0/roles"],
    ["PUT", "/api/v1/users/10/roles/1", { newRoleId: 2 }, "/api/v1/users/0/roles/1"],
    ["DELETE", "/api/v1/users/10/roles/1", undefined, "/api/v1/users/0/roles/1"]
];

for (const path of ["/api/v1/roles", "/api/v1/users/10/roles"]) {
    test(`rejects unauthenticated GET ${path}`, async () => {
        const response = await fetch(`${baseUrl}${path}`);

        assert.equal(response.status, 401);
        assert.ok((await response.json()).error);
    });
}
test("rejects unauthenticated access to the administrative user-role listing", async () => {
    const response = await fetch(`${baseUrl}/api/v1/users/roles`);
    assert.equal(response.status, 401);
});

test("requires System Admin to access the role catalog", async () => {
    const token = createToken(7, "Employee");

    const response = await fetch(`${baseUrl}/api/v1/roles`, {
        headers: { authorization: `Bearer ${token}` }
    });

    assert.equal(response.status, 403);
});

test("allows a user to retrieve their own roles", async () => {
    const token = createToken(10, "Employee");

    const response = await fetch(`${baseUrl}/api/v1/users/10/roles`, {
        headers: { authorization: `Bearer ${token}` }
    });

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, queryResults.userRoles);
});

test("blocks a user from retrieving another user's roles", async () => {
    const token = createToken(7, "Employee");
    const response = await fetch(`${baseUrl}/api/v1/users/10/roles`, {
        headers: { authorization: `Bearer ${token}` }
    });

    assert.equal(response.status, 403);
});

test("allows a System Admin to retrieve another user's roles", async () => {
    const token = createToken(7, "System Admin");
    const response = await fetch(`${baseUrl}/api/v1/users/10/roles`, {
        headers: { authorization: `Bearer ${token}` }
    });

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, queryResults.userRoles);
});

test("allows System Admin to access the role catalog", async () => {
    const token = createToken(7, "System Admin");
    const response = await fetch(`${baseUrl}/api/v1/roles`, {
        headers: { authorization: `Bearer ${token}` }
    });

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, queryResults.roles);
});

test("allows only System Admins to list users and their roles", async () => {
    const employeeToken = createToken(7, "Employee");
    const denied = await fetch(`${baseUrl}/api/v1/users/roles`, {
        headers: { authorization: `Bearer ${employeeToken}` }
    });
    assert.equal(denied.status, 403);

    const adminToken = createToken(7, "System Admin");
    const response = await fetch(`${baseUrl}/api/v1/users/roles?page=2&pageSize=10`, {
        headers: { authorization: `Bearer ${adminToken}` }
    });
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.total, 1);
    assert.equal(result.data.users[0].userId, 10);
    assert.equal(result.data.users[0].email, "user@example.test");
    assert.deepEqual(result.data.users[0].roles, [{
        roleId: 1,
        roleName: "HR Manager",
        description: null
    }]);
    assert.equal("passwordHash" in result.data.users[0], false);
    assert.equal(userListQuery.skip, 10);
    assert.equal(userListQuery.take, 10);
});

test("blocks System Admin from granting themselves System Admin", async () => {
    const token = createToken(7, "System Admin");
    const response = await fetch(`${baseUrl}/api/v1/users/7/roles`, {
        method: "POST",
        headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json"
        },
        body: JSON.stringify({ roleId: 3 })
    });
    const result = await response.json();

    assert.equal(response.status, 403);
    assert.equal(result.error.code, "SELF_PRIVILEGE_ESCALATION");
});

test("blocks System Admin from replacing their own role with System Admin", async () => {
    const token = createToken(7, "System Admin");
    const response = await fetch(`${baseUrl}/api/v1/users/7/roles/1`, {
        method: "PUT",
        headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json"
        },
        body: JSON.stringify({ newRoleId: 3 })
    });
    const result = await response.json();

    assert.equal(response.status, 403);
    assert.equal(result.error.code, "SELF_PRIVILEGE_ESCALATION");
});

for (const [method, path, body, invalidPath] of roleChangeRoutes) {
    test(`rejects unauthenticated ${method} role changes`, async () => {
        const response = await fetch(`${baseUrl}${path}`, {
            method,
            headers: body ? { "content-type": "application/json" } : {},
            body: body ? JSON.stringify(body) : undefined
        });

        assert.equal(response.status, 401);
        assert.ok((await response.json()).error);
    });

    test(`rejects non-admin ${method} role changes`, async () => {
        const token = createToken(8, "HR Manager");
        const headers = { authorization: `Bearer ${token}` };

        if (body) {
            headers["content-type"] = "application/json";
        }

        const response = await fetch(`${baseUrl}${path}`, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined
        });

        assert.equal(response.status, 403);
        assert.ok((await response.json()).error);
    });

    test(`allows System Administrators through ${method} authorization`, async () => {
        const token = createToken(7, "System Admin");
        const headers = { authorization: `Bearer ${token}` };

        if (body) {
            headers["content-type"] = "application/json";
        }

        const response = await fetch(`${baseUrl}${invalidPath}`, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined
        });

        // Invalid IDs are rejected by the controller after authorization passes.
        assert.equal(response.status, 400);
        assert.equal((await response.json()).error.code, "INVALID_INPUT");
    });
}

// SCRUM-226: Successful role assignment
test("allows System Admin to assign a role successfully", async () => {
    const token = createToken(7, "System Admin");

    const response = await fetch(`${baseUrl}/api/v1/users/10/roles`, {
        method: "POST",
        headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json"
        },
        body: JSON.stringify({ roleId: 2 })
    });

    assert.equal(response.status, 201);

    const result = await response.json();

    assert.equal(result.message, "Role assigned successfully");
    assert.equal(result.data.userId, 10);
    assert.equal(result.data.roleId, 2);
});

// SCRUM-227: Validate role changes

test("rejects role update when newRoleId is missing", async () => {
    const token = createToken(7, "System Admin");

    const response = await fetch(
        `${baseUrl}/api/v1/users/10/roles/1`,
        {
            method: "PUT",
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json"
            },
            body: JSON.stringify({})
        }
    );

    assert.equal(response.status, 400);

    const result = await response.json();

    assert.equal(result.error.code, "INVALID_INPUT");
});

test("rejects role update when old and new role IDs are the same", async () => {
    const token = createToken(7, "System Admin");

    const response = await fetch(
        `${baseUrl}/api/v1/users/10/roles/2`,
        {
            method: "PUT",
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json"
            },
            body: JSON.stringify({ newRoleId: 2 })
        }
    );

    assert.equal(response.status, 400);

    const result = await response.json();

    assert.equal(result.error.code, "UNCHANGED_ROLE");
});

test("rejects role update when user does not exist", async () => {
    const token = createToken(7, "System Admin");

    const response = await fetch(
        `${baseUrl}/api/v1/users/999/roles/1`,
        {
            method: "PUT",
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json"
            },
            body: JSON.stringify({ newRoleId: 2 })
        }
    );

    assert.equal(response.status, 404);

    const result = await response.json();

    assert.equal(result.error.code, "USER_NOT_FOUND");
});

test("rejects role update when old role does not exist", async () => {
    const token = createToken(7, "System Admin");

    const response = await fetch(
        `${baseUrl}/api/v1/users/10/roles/999`,
        {
            method: "PUT",
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json"
            },
            body: JSON.stringify({ newRoleId: 2 })
        }
    );

    assert.equal(response.status, 404);

    const result = await response.json();

    assert.equal(result.error.code, "ROLE_NOT_FOUND");
});

test("rejects role update when new role does not exist", async () => {
    const token = createToken(7, "System Admin");

    const response = await fetch(
        `${baseUrl}/api/v1/users/10/roles/1`,
        {
            method: "PUT",
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json"
            },
            body: JSON.stringify({ newRoleId: 999 })
        }
    );

    assert.equal(response.status, 404);

    const result = await response.json();

    assert.equal(result.error.code, "ROLE_NOT_FOUND");
});

test("rejects role update when old role is not assigned to user", async () => {
    const token = createToken(7, "System Admin");

    const response = await fetch(
        `${baseUrl}/api/v1/users/10/roles/1`,
        {
            method: "PUT",
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json"
            },
            body: JSON.stringify({ newRoleId: 2 })
        }
    );

    assert.equal(response.status, 404);

    const result = await response.json();

    assert.equal(result.error.code, "USER_ROLE_NOT_FOUND");
});


test("rejects role update when new role is already assigned", async () => {
    duplicateRoleAssignment = true;

    try {
        const token = createToken(7, "System Admin");

        const response = await fetch(
            `${baseUrl}/api/v1/users/10/roles/1`,
            {
                method: "PUT",
                headers: {
                    authorization: `Bearer ${token}`,
                    "content-type": "application/json"
                },
                body: JSON.stringify({ newRoleId: 2 })
            }
        );

        assert.equal(response.status, 409);

        const result = await response.json();

        assert.equal(result.error.code, "ROLE_ALREADY_ASSIGNED");
    } finally {
        duplicateRoleAssignment = false;
    }
});


test("allows System Admin to update a role successfully", async () => {
    successfulRoleUpdate = true;

    try {
        const token = createToken(7, "System Admin");

        const response = await fetch(
            `${baseUrl}/api/v1/users/10/roles/1`,
            {
                method: "PUT",
                headers: {
                    authorization: `Bearer ${token}`,
                    "content-type": "application/json"
                },
                body: JSON.stringify({ newRoleId: 2 })
            }
        );

        assert.equal(response.status, 200);

        const result = await response.json();

        assert.equal(result.message, "Role updated successfully");
        assert.equal(result.data.userId, 10);
        assert.equal(result.data.roleId, 2);
    } finally {
        successfulRoleUpdate = false;
    }
});
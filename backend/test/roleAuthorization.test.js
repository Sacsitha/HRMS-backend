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
    userRoles: [{
        userId: 10,
        roleId: 1,
        role: { roleId: 1, roleName: "HR Manager" }
    }]
};
const prismaMock = {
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
        async findMany() {
            return queryResults.userRoles;
        },
        async findFirst({ where }) {
            return where.role.roleName.in.includes(users.getRoleName(where.userId))
                ? { userId: where.userId }
                : null;
        }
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
    const result = invokeMiddleware({ userId: 7, role: "SYSTEM_ADMIN" });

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

test("allows an authenticated user to access GET /api/v1/roles", async () => {
    const token = createToken(7, "Employee");
    const response = await fetch(`${baseUrl}/api/v1/roles`, {
        headers: { authorization: `Bearer ${token}` }
    });

    assert.notEqual(response.status, 401);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, queryResults.roles);
});

test("allows an authenticated user to access GET /api/v1/users/10/roles", async () => {
    const token = createToken(7, "Employee");
    const response = await fetch(`${baseUrl}/api/v1/users/10/roles`, {
        headers: { authorization: `Bearer ${token}` }
    });

    assert.notEqual(response.status, 401);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, queryResults.userRoles);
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

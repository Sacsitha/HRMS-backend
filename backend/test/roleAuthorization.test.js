const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const express = require("express");
const roleRoutes = require("../src/routes/roleRoutes");
const { isSystemAdmin } = require("../src/middleware/roleMiddleware");

const app = express();
app.use(express.json());
app.use((req, res, next) => {
    if (req.get("x-test-user") === "system-admin") {
        req.user = {
            userId: 7,
            userRoles: [{ role: { roleName: "System Admin" } }]
        };
    } else if (req.get("x-test-user") === "non-admin") {
        req.user = {
            userId: 8,
            userRoles: [{ role: { roleName: "HR Manager" } }]
        };
    }

    next();
});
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

for (const [method, path, body, invalidPath] of roleChangeRoutes) {
    test(`rejects unauthenticated ${method} role changes`, async () => {
        const response = await fetch(`${baseUrl}${path}`, {
            method,
            headers: body ? { "content-type": "application/json" } : {},
            body: body ? JSON.stringify(body) : undefined
        });

        assert.equal(response.status, 401);
        assert.equal((await response.json()).error.code, "UNAUTHENTICATED");
    });

    test(`rejects non-admin ${method} role changes`, async () => {
        const headers = { "x-test-user": "non-admin" };
        if (body) {
            headers["content-type"] = "application/json";
        }

        const response = await fetch(`${baseUrl}${path}`, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined
        });

        assert.equal(response.status, 403);
        assert.equal((await response.json()).error.code, "FORBIDDEN");
    });

    test(`allows System Administrators through ${method} authorization`, async () => {
        const headers = { "x-test-user": "system-admin" };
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

const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "test-secret-with-at-least-32-characters";

const prisma = require("../src/config/prisma");
const {
    getOwnProfile,
    listEmployees,
    updateEmployee,
    updateOwnProfile,
    validateEmployeeListQuery,
    validateEmployeeUpdate,
    validateProfileUpdate,
    validateRegistration
} = require("../src/controllers/employeeController");
const { login } = require("../src/controllers/authController");
const authenticate = require("../src/middleware/authenticate");
const authorizeRole = require("../src/middleware/authorizeRole");
const { hashPassword, verifyPassword } = require("../src/utils/password");
const app = require("../src/app");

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
        }
    };
}

test("validates and normalizes registration input", () => {
    const result = validateRegistration({
        fullName: "  Alex Employee ",
        email: "  ALEX@example.com ",
        password: "a-long-password",
        phone: " +1 555 0100 "
    });

    assert.equal(result.error, undefined);
    assert.deepEqual(result.value, {
        fullName: "Alex Employee",
        email: "alex@example.com",
        password: "a-long-password",
        phone: "+1 555 0100"
    });
});

test("allows registration without an optional phone number", () => {
    const result = validateRegistration({
        fullName: "Alex Employee",
        email: "alex@example.com",
        password: "a-long-password"
    });

    assert.equal(result.error, undefined);
    assert.equal(result.value.phone, null);
});

test("rejects missing fields, malformed email, short password, and invalid phone", () => {
    const required = validateRegistration({});
    const email = validateRegistration({
        fullName: "Alex Employee",
        email: "not-an-email",
        password: "a-long-password"
    });
    const password = validateRegistration({
        fullName: "Alex Employee",
        email: "alex@example.com",
        password: "short"
    });
    const phone = validateRegistration({
        fullName: "Alex Employee",
        email: "alex@example.com",
        password: "a-long-password",
        phone: 123
    });

    assert.match(required.error, /fullName/);
    assert.match(email.error, /valid email/);
    assert.match(password.error, /password/);
    assert.match(phone.error, /phone/);
});

test("validates only editable profile fields", () => {
    assert.deepEqual(validateProfileUpdate({
        fullName: "  Alex Updated ",
        phone: " +1 555 0100 "
    }).value, {
        fullName: "Alex Updated",
        phone: "+1 555 0100"
    });
    assert.deepEqual(validateProfileUpdate({ phone: null }).value, { phone: null });
    assert.match(validateProfileUpdate({}).error, /at least one/i);
    assert.match(validateProfileUpdate({ email: "other@example.com" }).error, /cannot be updated/);
    assert.match(validateProfileUpdate({ userId: 99 }).error, /cannot be updated/);
    assert.match(validateProfileUpdate({ fullName: "  " }).error, /fullName/);
    assert.match(validateProfileUpdate({ phone: 123 }).error, /phone/);
});

test("validates employee directory pagination and search filters", () => {
    assert.deepEqual(validateEmployeeListQuery({
        page: "2",
        limit: "10",
        search: "alex",
        email: "example.com"
    }).value, {
        page: 2,
        limit: 10,
        skip: 10,
        where: {
            email: { contains: "example.com", mode: "insensitive" },
            OR: [
                { fullName: { contains: "alex", mode: "insensitive" } },
                { email: { contains: "alex", mode: "insensitive" } },
                { phone: { contains: "alex", mode: "insensitive" } }
            ]
        }
    });
    assert.match(validateEmployeeListQuery({ limit: "101" }).error, /between 1 and 100/);
    assert.match(validateEmployeeListQuery({ search: 23 }).error, /search/);
    assert.match(validateEmployeeListQuery({ department: "Finance" }).error, /not supported/);
});

test("validates admin employee updates without allowing protected fields", () => {
    assert.deepEqual(validateEmployeeUpdate({
        fullName: "  Alex Updated ",
        email: " ALEX@EXAMPLE.COM ",
        phone: null
    }).value, {
        fullName: "Alex Updated",
        email: "alex@example.com",
        phone: null
    });
    assert.match(validateEmployeeUpdate({ userId: 99 }).error, /cannot be updated/);
    assert.match(validateEmployeeUpdate({ email: "not-an-email" }).error, /valid email/);
});

test("stores passwords as salted scrypt hashes", async () => {
    const firstHash = await hashPassword("a-long-password");
    const secondHash = await hashPassword("a-long-password");

    assert.match(firstHash, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    assert.notEqual(firstHash, secondHash);
    assert.equal(firstHash.includes("a-long-password"), false);
    assert.equal(await verifyPassword("a-long-password", firstHash), true);
    assert.equal(await verifyPassword("wrong-password", firstHash), false);
});

test("updates only the authenticated employee and writes before/after audit values", async () => {
    const originalTransaction = prisma.$transaction;
    const calls = [];

    prisma.$transaction = async (callback) => callback({
        employee: {
            findUnique: async (args) => {
                calls.push({ operation: "findUnique", args });
                return {
                    employeeId: 23,
                    fullName: "Alex Employee",
                    email: "alex@example.com",
                    phone: null
                };
            },
            update: async (args) => {
                calls.push({ operation: "update", args });
                return {
                    employeeId: 23,
                    fullName: args.data.fullName,
                    email: "alex@example.com",
                    phone: null
                };
            }
        },
        employeeProfileAudit: {
            create: async (args) => {
                calls.push({ operation: "audit", args });
            }
        }
    });

    try {
        const response = createResponse();

        await updateOwnProfile({
            auth: { userId: 7 },
            body: { fullName: "Alex Updated", email: "attacker@example.com" }
        }, response);

        assert.equal(response.statusCode, 400);
        assert.equal(calls.length, 0);

        await updateOwnProfile({
            auth: { userId: 7 },
            body: { fullName: "Alex Updated" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.deepEqual(calls[0].args.where, { userId: 7 });
        assert.deepEqual(calls[1].args.where, { employeeId: 23 });
        assert.deepEqual(calls[1].args.data, { fullName: "Alex Updated" });
        assert.deepEqual(calls[2].args.data, {
            employeeId: 23,
            actorUserId: 7,
            changedFields: ["fullName"],
            oldValues: { fullName: "Alex Employee" },
            newValues: { fullName: "Alex Updated" }
        });
        assert.equal(response.body.employee.email, "alex@example.com");
    } finally {
        prisma.$transaction = originalTransaction;
    }
});

test("does not create an audit record when values do not change", async () => {
    const originalTransaction = prisma.$transaction;
    let updateCalled = false;
    let auditCalled = false;

    prisma.$transaction = async (callback) => callback({
        employee: {
            findUnique: async () => ({
                employeeId: 23,
                fullName: "Alex Employee",
                email: "alex@example.com",
                phone: null
            }),
            update: async () => {
                updateCalled = true;
            }
        },
        employeeProfileAudit: {
            create: async () => {
                auditCalled = true;
            }
        }
    });

    try {
        const response = createResponse();

        await updateOwnProfile({
            auth: { userId: 7 },
            body: { fullName: "Alex Employee" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(updateCalled, false);
        assert.equal(auditCalled, false);
        assert.equal(response.body.message, "No profile changes to save.");
    } finally {
        prisma.$transaction = originalTransaction;
    }
});

test("lists employees with validated filters and pagination", async () => {
    const originalFindMany = prisma.employee.findMany;
    const originalCount = prisma.employee.count;
    const calls = [];

    prisma.employee.findMany = async (args) => {
        calls.push({ operation: "findMany", args });
        return [{ employeeId: 23, fullName: "Alex Employee", email: "alex@example.com", phone: null }];
    };
    prisma.employee.count = async (args) => {
        calls.push({ operation: "count", args });
        return 21;
    };

    try {
        const response = createResponse();
        await listEmployees({ query: { page: "2", limit: "10", search: "alex" } }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(calls[0].args.skip, 10);
        assert.equal(calls[0].args.take, 10);
        assert.deepEqual(calls[0].args.where, calls[1].args.where);
        assert.deepEqual(response.body.pagination, { page: 2, limit: 10, total: 21, totalPages: 3 });
    } finally {
        prisma.employee.findMany = originalFindMany;
        prisma.employee.count = originalCount;
    }
});

test("admin record updates synchronize account email and record audit values", async () => {
    const originalTransaction = prisma.$transaction;
    const calls = [];

    prisma.$transaction = async (callback) => callback({
        employee: {
            findUnique: async (args) => {
                calls.push({ operation: "findUnique", args });
                return {
                    employeeId: 23,
                    userId: 7,
                    fullName: "Alex Employee",
                    email: "alex@example.com",
                    phone: null
                };
            },
            update: async (args) => {
                calls.push({ operation: "update", args });
                return {
                    employeeId: 23,
                    fullName: args.data.fullName,
                    email: args.data.email,
                    phone: null
                };
            }
        },
        user: {
            update: async (args) => calls.push({ operation: "userUpdate", args })
        },
        employeeProfileAudit: {
            create: async (args) => calls.push({ operation: "audit", args })
        }
    });

    try {
        const response = createResponse();
        await updateEmployee({
            auth: { userId: 99 },
            params: { employeeId: "23" },
            body: { fullName: "Alex Updated", email: "new@example.com" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.deepEqual(calls[0].args.where, { employeeId: 23 });
        assert.deepEqual(calls[1].args, {
            where: { userId: 7 },
            data: { email: "new@example.com" }
        });
        assert.deepEqual(calls[2].args.data, {
            fullName: "Alex Updated",
            email: "new@example.com"
        });
        assert.deepEqual(calls[3].args.data, {
            employeeId: 23,
            actorUserId: 99,
            changedFields: ["fullName", "email"],
            oldValues: { fullName: "Alex Employee", email: "alex@example.com" },
            newValues: { fullName: "Alex Updated", email: "new@example.com" }
        });
    } finally {
        prisma.$transaction = originalTransaction;
    }
});

test("employee directory and cross-record updates require the System Admin role", async () => {
    const originalRoleLookup = prisma.userRole.findFirst;
    const originalFindMany = prisma.employee.findMany;
    const originalCount = prisma.employee.count;
    const originalRevokedTokenLookup = prisma.revokedToken.findUnique;
    let roleLookupCalls = 0;
    let employeeQueryCalls = 0;
    prisma.revokedToken.findUnique = async () => null;
    prisma.userRole.findFirst = async (args) => {
        roleLookupCalls += 1;
        assert.deepEqual(args.where, { userId: 7, role: { roleName: "System Admin" } });
        return null;
    };
    prisma.employee.findMany = async () => {
        employeeQueryCalls += 1;
        return [];
    };
    prisma.employee.count = async () => 0;

    try {
        const response = createResponse();
        let nextCalled = false;
        await authorizeRole("System Admin")(
            { auth: { userId: 7 } },
            response,
            () => { nextCalled = true; }
        );

        assert.equal(response.statusCode, 403);
        assert.equal(nextCalled, false);

        const server = app.listen(0, "127.0.0.1");

        try {
            await once(server, "listening");
            const baseUrl = `http://127.0.0.1:${server.address().port}`;
            const anonymousResponse = await fetch(`${baseUrl}/api/employees`);
            assert.equal(anonymousResponse.status, 401);

            const token = jwt.sign(
                { sub: "7" },
                process.env.JWT_SECRET,
                { algorithm: "HS256", expiresIn: "1h" }
            );
            const deniedResponse = await fetch(`${baseUrl}/api/employees`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const deniedUpdateResponse = await fetch(`${baseUrl}/api/employees/23`, {
                method: "PATCH",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ fullName: "Not allowed" })
            });

            assert.equal(deniedResponse.status, 403);
            assert.equal(deniedUpdateResponse.status, 403);
            assert.equal(roleLookupCalls, 3);
            assert.equal(employeeQueryCalls, 0);

            prisma.userRole.findFirst = async () => {
                roleLookupCalls += 1;
                return { userId: 7 };
            };
            const allowedResponse = await fetch(`${baseUrl}/api/employees`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            assert.equal(allowedResponse.status, 200);
            assert.equal(roleLookupCalls, 4);
            assert.equal(employeeQueryCalls, 1);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    } finally {
        prisma.userRole.findFirst = originalRoleLookup;
        prisma.employee.findMany = originalFindMany;
        prisma.employee.count = originalCount;
        prisma.revokedToken.findUnique = originalRevokedTokenLookup;
    }
});

test("requires a valid bearer token for profile authentication", async () => {
    for (const authorization of [undefined, "Bearer invalid-token"]) {
        const response = createResponse();
        let nextCalled = false;
        const req = {
            get: () => authorization
        };

        await authenticate(req, response, () => {
            nextCalled = true;
        });

        assert.equal(response.statusCode, 401);
        assert.equal(nextCalled, false);
    }
});

test("logs in linked employee accounts and returns a signed one-hour token", async () => {
    const originalFindUnique = prisma.user.findUnique;
    const passwordHash = await hashPassword("a-long-password");

    prisma.user.findUnique = async () => ({
        userId: 7,
        email: "alex@example.com",
        passwordHash,
        employee: { employeeId: 23 }
    });

    try {
        const response = createResponse();

        await login({
            body: { email: "ALEX@example.com", password: "a-long-password" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(response.body.tokenType, "Bearer");
        assert.equal(response.body.expiresIn, 3600);
        assert.equal(
            jwt.verify(response.body.token, process.env.JWT_SECRET, { algorithms: ["HS256"] }).sub,
            "7"
        );
    } finally {
        prisma.user.findUnique = originalFindUnique;
    }
});

test("login API accepts valid credentials and rejects invalid credentials and input", async () => {
    const originalFindUnique = prisma.user.findUnique;
    const passwordHash = await hashPassword("a-long-password");

    prisma.user.findUnique = async ({ where }) => where.email === "alex@example.com"
        ? {
            userId: 7,
            email: "alex@example.com",
            passwordHash,
            employee: { employeeId: 23 }
        }
        : null;

    const server = app.listen(0, "127.0.0.1");

    try {
        await once(server, "listening");
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const validResponse = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "ALEX@example.com", password: "a-long-password" })
        });
        const validBody = await validResponse.json();
        const invalidPasswordResponse = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "alex@example.com", password: "wrong-password" })
        });
        const unknownAccountResponse = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "unknown@example.com", password: "a-long-password" })
        });
        const invalidInputResponse = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "not-an-email", password: "a-long-password" })
        });

        assert.equal(validResponse.status, 200);
        assert.equal(validBody.tokenType, "Bearer");
        assert.equal(validBody.expiresIn, 3600);
        assert.equal(invalidPasswordResponse.status, 401);
        assert.deepEqual(await invalidPasswordResponse.json(), { error: "Invalid email or password." });
        assert.equal(unknownAccountResponse.status, 401);
        assert.deepEqual(await unknownAccountResponse.json(), { error: "Invalid email or password." });
        assert.equal(invalidInputResponse.status, 400);
        assert.deepEqual(await invalidInputResponse.json(), {
            error: "A valid email and password are required."
        });
    } finally {
        await new Promise((resolve) => server.close(resolve));
        prisma.user.findUnique = originalFindUnique;
    }
});

test("logout API revokes the bearer token for subsequent protected requests", async () => {
    const originalRevokedTokenLookup = prisma.revokedToken.findUnique;
    const originalRevokedTokenUpsert = prisma.revokedToken.upsert;
    const originalRevokedTokenDeleteMany = prisma.revokedToken.deleteMany;
    const revokedTokens = new Map();
    prisma.revokedToken.findUnique = async ({ where }) => revokedTokens.get(where.tokenHash) || null;
    prisma.revokedToken.upsert = async ({ where, create }) => {
        revokedTokens.set(where.tokenHash, create);
        return create;
    };
    prisma.revokedToken.deleteMany = async () => ({ count: 0 });

    const token = jwt.sign(
        { sub: "7" },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: "1h" }
    );
    const server = app.listen(0, "127.0.0.1");

    try {
        await once(server, "listening");
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const missingTokenResponse = await fetch(`${baseUrl}/api/auth/logout`, {
            method: "POST"
        });
        const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` }
        });
        const protectedResponse = await fetch(`${baseUrl}/api/employees/me`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const repeatedLogoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` }
        });

        assert.equal(missingTokenResponse.status, 401);
        assert.equal(logoutResponse.status, 200);
        assert.deepEqual(await logoutResponse.json(), { message: "Logged out successfully." });
        assert.equal(protectedResponse.status, 401);
        assert.equal(repeatedLogoutResponse.status, 401);
    } finally {
        await new Promise((resolve) => server.close(resolve));
        prisma.revokedToken.findUnique = originalRevokedTokenLookup;
        prisma.revokedToken.upsert = originalRevokedTokenUpsert;
        prisma.revokedToken.deleteMany = originalRevokedTokenDeleteMany;
    }
});

test("uses the authenticated user ID, not a requested employee ID, to retrieve the profile", async () => {
    const originalFindUnique = prisma.employee.findUnique;
    const originalRevokedTokenLookup = prisma.revokedToken.findUnique;
    let query;

    prisma.employee.findUnique = async (args) => {
        query = args;
        return {
            employeeId: 23,
            fullName: "Alex Employee",
            email: "alex@example.com",
            phone: null
        };
    };
    prisma.revokedToken.findUnique = async () => null;

    try {
        const token = jwt.sign(
            { sub: "7" },
            process.env.JWT_SECRET,
            { algorithm: "HS256", expiresIn: "1h" }
        );
        const response = createResponse();
        const req = {
            get: () => `Bearer ${token}`,
            params: { employeeId: "23" }
        };
        let nextCalled = false;

        await authenticate(req, response, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, true);

        await getOwnProfile(req, response);

        assert.deepEqual(query.where, { userId: 7 });
        assert.equal(response.statusCode, 200);
        assert.equal(response.body.employee.employeeId, 23);
        assert.equal("userId" in response.body.employee, false);
    } finally {
        prisma.employee.findUnique = originalFindUnique;
        prisma.revokedToken.findUnique = originalRevokedTokenLookup;
    }
});

test("profile endpoint rejects anonymous access and ignores another requested employee ID", async () => {
    const originalFindUnique = prisma.employee.findUnique;
    const originalRevokedTokenLookup = prisma.revokedToken.findUnique;
    prisma.revokedToken.findUnique = async () => null;
    let query;

    prisma.employee.findUnique = async (args) => {
        query = args;
        return {
            employeeId: 23,
            fullName: "Alex Employee",
            email: "alex@example.com",
            phone: null
        };
    };

    const server = app.listen(0, "127.0.0.1");

    try {
        await once(server, "listening");
        const address = server.address();
        const baseUrl = `http://127.0.0.1:${address.port}`;
        const anonymousResponse = await fetch(`${baseUrl}/api/employees/me?employeeId=23`);

        assert.equal(anonymousResponse.status, 401);
        assert.equal(query, undefined);
        const anonymousUpdateResponse = await fetch(`${baseUrl}/api/employees/me`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fullName: "Unauthorized update" })
        });
        assert.equal(anonymousUpdateResponse.status, 401);

        const token = jwt.sign(
            { sub: "7" },
            process.env.JWT_SECRET,
            { algorithm: "HS256", expiresIn: "1h" }
        );
        const profileResponse = await fetch(
            `${baseUrl}/api/employees/me?employeeId=23`,
            { headers: { Authorization: `Bearer ${token}` } }
        );
        const profileBody = await profileResponse.json();

        assert.equal(profileResponse.status, 200);
        assert.deepEqual(query.where, { userId: 7 });
        assert.equal(profileBody.employee.employeeId, 23);
    } finally {
        await new Promise((resolve) => server.close(resolve));
        prisma.employee.findUnique = originalFindUnique;
        prisma.revokedToken.findUnique = originalRevokedTokenLookup;
    }
});

test("returns not found when the authenticated account has no employee profile", async () => {
    const originalFindUnique = prisma.employee.findUnique;
    prisma.employee.findUnique = async () => null;

    try {
        const response = createResponse();

        await getOwnProfile({ auth: { userId: 99 } }, response);

        assert.equal(response.statusCode, 404);
        assert.deepEqual(response.body, { error: "Employee profile not found." });
    } finally {
        prisma.employee.findUnique = originalFindUnique;
    }
});

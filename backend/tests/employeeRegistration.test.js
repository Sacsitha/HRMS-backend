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
const {
    login,
    verifyOtp,
    hashOtp,
    OTP_TTL_MS,
    OTP_MAX_ATTEMPTS,
    LOGIN_MAX_ATTEMPTS,
    LOGIN_LOCKOUT_MS
} = require("../src/controllers/authController");
const otpDelivery = require("../src/utils/otpDelivery");
const authenticate = require("../src/middleware/authenticate");
const { createRateLimiter } = require("../src/middleware/rateLimit");
const { SESSION_COOKIE_NAME } = require("../src/config/session");
const { hashSessionId } = require("../src/utils/session");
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
        },
        cookie(name, value, options) {
            this.cookieValue = { name, value, options };
            return this;
        },
        clearCookie(name, options) {
            this.clearedCookie = { name, options };
            return this;
        },
        set(name, value) {
            this.headers = this.headers || {};
            this.headers[name] = value;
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
        assert.deepEqual(calls[0].args.where, { userId: 7, deletedAt: null });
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
        assert.deepEqual(calls[0].args.where, { employeeId: 23, deletedAt: null });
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

test("database-backed sessions preserve role authorization", async () => {
    const originalSessionLookup = prisma.session.findUnique;
    const originalRoleLookup = prisma.userRole.findFirst;
    const originalFindMany = prisma.employee.findMany;
    const originalCount = prisma.employee.count;
    const originalEmployeeLookup = prisma.employee.findUnique;
    const originalManagerLookup = prisma.employee.findFirst;
    let roleLookupCalls = 0;
    let employeeQueryCalls = 0;
    let activeRole = "Employee";
    const roleQueries = [];

    prisma.session.findUnique = async () => ({ userId: 7, expiresAt: new Date(Date.now() + 60_000) });
    prisma.userRole.findFirst = async (args) => {
        roleLookupCalls += 1;
        roleQueries.push(args.where.role.roleName.in);
        return args.where.role.roleName.in.includes(activeRole) ? { userId: 7 } : null;
    };
    prisma.employee.findMany = async () => {
        employeeQueryCalls += 1;
        return [];
    };
    prisma.employee.count = async () => 0;
    prisma.employee.findUnique = async () => ({
        userId: 99,
        employmentRecords: [{ managerName: "Another Manager" }]
    });
    prisma.employee.findFirst = async ({ where }) => (
        where.userId === 7 ? { fullName: "Morgan Manager" } : null
    );

    const server = app.listen(0, "127.0.0.1");
    try {
        await once(server, "listening");
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const denied = await fetch(`${baseUrl}/api/employees`, {
            headers: { Cookie: `${SESSION_COOKIE_NAME}=active-session` }
        });
        assert.equal(denied.status, 403);
        assert.equal(roleLookupCalls, 1);
        assert.equal(employeeQueryCalls, 0);

        for (const role of ["HR Manager", "HR Officer", "System Admin"]) {
            activeRole = role;
            const allowed = await fetch(`${baseUrl}/api/employees`, {
                headers: { Cookie: `${SESSION_COOKIE_NAME}=active-session` }
            });
            assert.equal(allowed.status, 200, `${role} should be able to list employees`);

            const updateAllowed = await fetch(`${baseUrl}/api/employees/23`, {
                method: "PATCH",
                headers: {
                    Cookie: `${SESSION_COOKIE_NAME}=active-session`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({})
            });
            assert.equal(updateAllowed.status, 400, `${role} should pass authorization for employee updates`);
        }

        activeRole = "Department Manager";
        const restricted = await fetch(`${baseUrl}/api/employees/23`, {
            method: "PATCH",
            headers: {
                Cookie: `${SESSION_COOKIE_NAME}=active-session`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ fullName: "Updated" })
        });
        assert.equal(restricted.status, 403);
        assert.equal(roleLookupCalls, 16);
        assert.equal(employeeQueryCalls, 3);
        const generalRoleQueries = roleQueries.filter((roles) => roles.length > 1);
        assert.ok(generalRoleQueries.every((roles) => roles.includes("System Admin")));
        assert.ok(generalRoleQueries.every((roles) => roles.includes("HR Manager")));
        assert.ok(generalRoleQueries.every((roles) => roles.includes("HR Officer")));
    } finally {
        await new Promise((resolve) => server.close(resolve));
        prisma.session.findUnique = originalSessionLookup;
        prisma.userRole.findFirst = originalRoleLookup;
        prisma.employee.findMany = originalFindMany;
        prisma.employee.count = originalCount;
        prisma.employee.findUnique = originalEmployeeLookup;
        prisma.employee.findFirst = originalManagerLookup;
    }
});

test("rejects missing, invalid, and expired sessions", async () => {
    const originalSessionLookup = prisma.session.findUnique;
    prisma.session.findUnique = async ({ where }) => where.sessionHash === hashSessionId("expired-session")
        ? { userId: 7, expiresAt: new Date(Date.now() - 1) }
        : null;

    try {
        for (const sessionId of [undefined, "invalid-session", "expired-session"]) {
            const response = createResponse();
            let nextCalled = false;
            const req = {
                get: () => undefined,
                cookies: sessionId ? { [SESSION_COOKIE_NAME]: sessionId } : {}
            };
            await authenticate(req, response, () => { nextCalled = true; });
            assert.equal(response.statusCode, 401);
            assert.equal(nextCalled, false);
        }
    } finally {
        prisma.session.findUnique = originalSessionLookup;
    }
});

test("authenticates active server-side sessions", async () => {
    const originalSessionLookup = prisma.session.findUnique;
    prisma.session.findUnique = async () => ({ userId: 7, expiresAt: new Date(Date.now() + 60_000) });

    try {
        const req = {
            get: () => undefined,
            cookies: { [SESSION_COOKIE_NAME]: "active-session" }
        };
        const response = createResponse();
        let nextCalled = false;
        await authenticate(req, response, () => { nextCalled = true; });
        assert.equal(nextCalled, true);
        assert.equal(req.auth.userId, 7);
        assert.equal(req.auth.sessionHash, hashSessionId("active-session"));
    } finally {
        prisma.session.findUnique = originalSessionLookup;
    }
});

test("authenticates valid JWT bearer tokens against their active server-side session", async () => {
    const originalSessionLookup = prisma.session.findUnique;
    const sessionHash = hashSessionId("active-session");
    prisma.session.findUnique = async ({ where }) => where.sessionHash === sessionHash
        ? { userId: 7, expiresAt: new Date(Date.now() + 60_000) }
        : null;

    try {
        const token = jwt.sign(
            { sub: "7", sid: sessionHash },
            process.env.JWT_SECRET,
            { algorithm: "HS256", expiresIn: "1h" }
        );
        const req = {
            get: (name) => name === "authorization" ? `Bearer ${token}` : undefined,
            cookies: {}
        };
        const response = createResponse();
        let nextCalled = false;
        await authenticate(req, response, () => { nextCalled = true; });
        assert.equal(nextCalled, true);
        assert.equal(req.auth.userId, 7);
        assert.equal(req.auth.sessionHash, sessionHash);
    } finally {
        prisma.session.findUnique = originalSessionLookup;
    }
});

test("rejects expired JWT bearer tokens", async () => {
    const originalSessionLookup = prisma.session.findUnique;
    let sessionLookupCalled = false;
    prisma.session.findUnique = async () => {
        sessionLookupCalled = true;
        return null;
    };

    try {
        const token = jwt.sign(
            { sub: "7", sid: hashSessionId("expired-session") },
            process.env.JWT_SECRET,
            { algorithm: "HS256", expiresIn: -1 }
        );
        const response = createResponse();
        await authenticate({
            get: () => `Bearer ${token}`,
            cookies: {}
        }, response, () => assert.fail("Expired token must not authenticate."));
        assert.equal(response.statusCode, 401);
        assert.equal(sessionLookupCalled, false);
    } finally {
        prisma.session.findUnique = originalSessionLookup;
    }
});

test("login creates a short-lived hashed email-code challenge without returning the code", async () => {
    const originalUserLookup = prisma.user.findUnique;
    const originalUserUpdate = prisma.user.update;
    const originalChallengeCreate = prisma.otpChallenge.create;
    const originalChallengeDeleteMany = prisma.otpChallenge.deleteMany;
    const originalChallengeCount = prisma.otpChallenge.count;
    const originalPrintEmailCode = otpDelivery.printEmailCode;
    const originalPrintSmsCode = otpDelivery.printSmsCode;
    const passwordHash = await hashPassword("a-long-password");
    let savedChallenge;
    const deliveries = [];
    prisma.user.findUnique = async () => ({
        userId: 7,
        email: "alex@example.com",
        passwordHash,
        loginFailedAttempts: 0,
        loginLockedUntil: null,
        employee: { employeeId: 23, phone: "+15550100100" }
    });
    prisma.user.update = async () => ({ loginFailedAttempts: 0 });
    prisma.otpChallenge.create = async ({ data }) => { savedChallenge = data; return data; };
    prisma.otpChallenge.deleteMany = async () => ({ count: 0 });
    prisma.otpChallenge.count = async () => 0;
    otpDelivery.printEmailCode = (email, code) => deliveries.push({ channel: "email", email, code });
    otpDelivery.printSmsCode = () => assert.fail("SMS code must wait for email verification.");

    try {
        const response = createResponse();
        await login({ body: { email: "ALEX@example.com", password: "a-long-password" } }, response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.body.message, "Email verification code generated.");
        assert.equal(response.body.nextStep, "email");
        assert.equal(response.body.expiresIn, OTP_TTL_MS / 1000);
        assert.match(response.body.challengeId, /^[a-f0-9]{64}$/);
        assert.equal("emailOtp" in response.body, false);
        assert.equal("smsOtp" in response.body, false);
        assert.equal("code" in response.body, false);
        assert.equal(response.cookieValue, undefined);
        assert.equal(savedChallenge.userId, 7);
        assert.equal(savedChallenge.challengeHash, require("node:crypto")
            .createHash("sha256").update(response.body.challengeId).digest("hex"));
        assert.match(savedChallenge.emailOtpHash, /^[a-f0-9]{64}$/);
        assert.equal(savedChallenge.smsOtpHash, undefined);
        assert.ok(savedChallenge.expiresAt > new Date());
        assert.equal(deliveries.length, 1);
        assert.equal(deliveries[0].email, "alex@example.com");
        assert.match(deliveries[0].code, /^\d{6}$/);
    } finally {
        prisma.user.findUnique = originalUserLookup;
        prisma.user.update = originalUserUpdate;
        prisma.otpChallenge.create = originalChallengeCreate;
        prisma.otpChallenge.deleteMany = originalChallengeDeleteMany;
        prisma.otpChallenge.count = originalChallengeCount;
        otpDelivery.printEmailCode = originalPrintEmailCode;
        otpDelivery.printSmsCode = originalPrintSmsCode;
    }
});

test("login endpoint sets cookie attributes and rejects invalid credentials", async () => {
    const originalUserLookup = prisma.user.findUnique;
    const originalUserUpdate = prisma.user.update;
    const originalChallengeCreate = prisma.otpChallenge.create;
    const originalChallengeDeleteMany = prisma.otpChallenge.deleteMany;
    const originalChallengeCount = prisma.otpChallenge.count;
    const originalPrintEmailCode = otpDelivery.printEmailCode;
    const passwordHash = await hashPassword("a-long-password");
    prisma.user.findUnique = async ({ where }) => where.email === "alex@example.com"
        ? {
            userId: 7,
            email: "alex@example.com",
            passwordHash,
            loginFailedAttempts: 0,
            loginLockedUntil: null,
            employee: { employeeId: 23, phone: "+15550100100" }
        }
        : null;
    prisma.user.update = async ({ data }) => ({
        loginFailedAttempts: data.loginFailedAttempts && data.loginFailedAttempts.increment
            ? data.loginFailedAttempts.increment
            : 0
    });
    prisma.otpChallenge.create = async ({ data }) => data;
    prisma.otpChallenge.deleteMany = async () => ({ count: 0 });
    prisma.otpChallenge.count = async () => 0;
    otpDelivery.printEmailCode = () => {};

    const server = app.listen(0, "127.0.0.1");
    try {
        await once(server, "listening");
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const valid = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "ALEX@example.com", password: "a-long-password" })
        });
        const body = await valid.json();
        const invalidPassword = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "alex@example.com", password: "wrong-password" })
        });
        const invalidInput = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "bad-email", password: "a-long-password" })
        });
        const unknownAccount = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "unknown@example.com", password: "wrong-password" })
        });

        assert.equal(valid.status, 200);
        assert.equal(body.message, "Email verification code generated.");
        assert.equal(body.nextStep, "email");
        assert.equal("code" in body, false);
        assert.match(body.challengeId, /^[a-f0-9]{64}$/);
        assert.equal(valid.headers.get("set-cookie"), null);
        assert.equal(invalidPassword.status, 401);
        assert.deepEqual(await invalidPassword.json(), await unknownAccount.json());
        assert.equal(invalidInput.status, 400);
    } finally {
        await new Promise((resolve) => server.close(resolve));
        prisma.user.findUnique = originalUserLookup;
        prisma.user.update = originalUserUpdate;
        prisma.otpChallenge.create = originalChallengeCreate;
        prisma.otpChallenge.deleteMany = originalChallengeDeleteMany;
        prisma.otpChallenge.count = originalChallengeCount;
        otpDelivery.printEmailCode = originalPrintEmailCode;
    }
});

test("authentication rate limiter blocks excess requests and recovers after its window", () => {
    const originalNow = Date.now;
    let now = 1_000;
    // Advance a fake clock to test expiry deterministically without waiting for a real window.
    Date.now = () => now;
    const rateLimit = createRateLimiter({ limit: 2, windowMs: 1_000 });

    try {
        let nextCalls = 0;
        rateLimit({ ip: "192.0.2.1" }, createResponse(), () => { nextCalls += 1; });
        rateLimit({ ip: "192.0.2.1" }, createResponse(), () => { nextCalls += 1; });
        const blockedResponse = createResponse();
        rateLimit({ ip: "192.0.2.1" }, blockedResponse, () => { nextCalls += 1; });

        assert.equal(nextCalls, 2);
        assert.equal(blockedResponse.statusCode, 429);
        assert.equal(blockedResponse.headers["Retry-After"], "1");

        now += 1_001;
        rateLimit({ ip: "192.0.2.1" }, createResponse(), () => { nextCalls += 1; });
        assert.equal(nextCalls, 3);
    } finally {
        Date.now = originalNow;
    }
});

test("failed login attempts lock the account and allow recovery after the lockout expires", async () => {
    const originalUserLookup = prisma.user.findUnique;
    const originalUserUpdate = prisma.user.update;
    const originalUserUpdateMany = prisma.user.updateMany;
    const originalChallengeCreate = prisma.otpChallenge.create;
    const originalChallengeDeleteMany = prisma.otpChallenge.deleteMany;
    const originalChallengeCount = prisma.otpChallenge.count;
    const originalPrintEmailCode = otpDelivery.printEmailCode;
    const passwordHash = await hashPassword("a-long-password");
    const account = {
        userId: 7,
        email: "alex@example.com",
        passwordHash,
        loginFailedAttempts: 0,
        loginLockedUntil: null,
        employee: { employeeId: 23, phone: "+15550100100" }
    };
    let challengeCreated = false;
    // These Prisma stubs model the persisted attempt counter and lock timestamp.
    prisma.user.findUnique = async () => ({ ...account });
    prisma.user.update = async ({ data }) => {
        if (data.loginFailedAttempts && data.loginFailedAttempts.increment) {
            account.loginFailedAttempts += data.loginFailedAttempts.increment;
        } else {
            account.loginFailedAttempts = data.loginFailedAttempts;
            account.loginLockedUntil = data.loginLockedUntil;
        }
        return { loginFailedAttempts: account.loginFailedAttempts };
    };
    prisma.user.updateMany = async ({ data }) => {
        account.loginLockedUntil = data.loginLockedUntil;
        return { count: 1 };
    };
    prisma.otpChallenge.create = async ({ data }) => {
        challengeCreated = true;
        return data;
    };
    prisma.otpChallenge.deleteMany = async () => ({ count: 0 });
    prisma.otpChallenge.count = async () => 0;
    otpDelivery.printEmailCode = () => {};

    try {
        for (let attempt = 1; attempt <= LOGIN_MAX_ATTEMPTS; attempt += 1) {
            const response = createResponse();
            await login({ body: { email: account.email, password: "wrong-password" } }, response);
            assert.equal(response.statusCode, 401);
            assert.equal(account.loginFailedAttempts, attempt);
        }
        assert.ok(account.loginLockedUntil > new Date());
        assert.equal(account.loginLockedUntil.getTime() <= Date.now() + LOGIN_LOCKOUT_MS, true);

        const lockedResponse = createResponse();
        await login({ body: { email: account.email, password: "a-long-password" } }, lockedResponse);
        assert.equal(lockedResponse.statusCode, 401);
        assert.deepEqual(lockedResponse.body, { error: "Unable to sign in with the supplied credentials." });
        assert.equal(challengeCreated, false);

        account.loginLockedUntil = new Date(Date.now() - 1);
        const recoveredResponse = createResponse();
        await login({ body: { email: account.email, password: "a-long-password" } }, recoveredResponse);
        assert.equal(recoveredResponse.statusCode, 200);
        assert.equal(account.loginFailedAttempts, 0);
        assert.equal(account.loginLockedUntil, null);
        assert.equal(challengeCreated, true);
    } finally {
        prisma.user.findUnique = originalUserLookup;
        prisma.user.update = originalUserUpdate;
        prisma.user.updateMany = originalUserUpdateMany;
        prisma.otpChallenge.create = originalChallengeCreate;
        prisma.otpChallenge.deleteMany = originalChallengeDeleteMany;
        prisma.otpChallenge.count = originalChallengeCount;
        otpDelivery.printEmailCode = originalPrintEmailCode;
    }
});

test("OTP verification rejects incorrect and expired codes and locks after five attempts", async () => {
    const originalChallengeLookup = prisma.otpChallenge.findUnique;
    const originalChallengeUpdate = prisma.otpChallenge.updateMany;
    const challengeId = "a".repeat(64);
    const challengeHash = require("node:crypto")
        .createHash("sha256").update(challengeId).digest("hex");
    const challenge = {
        challengeHash,
        userId: 7,
        emailOtpHash: hashOtp(challengeHash, "email", "123456"),
        smsOtpHash: null,
        attempts: 0,
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        consumedAt: null
    };
    prisma.otpChallenge.findUnique = async () => challenge;
    prisma.otpChallenge.updateMany = async ({ data }) => {
        challenge.attempts += data.attempts.increment;
        return { count: 1 };
    };

    try {
        for (let attempt = 1; attempt <= OTP_MAX_ATTEMPTS; attempt += 1) {
            const response = createResponse();
            await verifyOtp({
                body: { challengeId, code: "000000" }
            }, response);
            assert.equal(response.statusCode, 401);
            assert.equal(challenge.attempts, attempt);
        }

        const lockedResponse = createResponse();
        await verifyOtp({
            body: { challengeId, code: "123456" }
        }, lockedResponse);
        assert.equal(lockedResponse.statusCode, 401);
        assert.equal(lockedResponse.cookieValue, undefined);

        challenge.emailOtpHash = null;
        challenge.smsOtpHash = hashOtp(challengeHash, "sms", "654321");
        challenge.attempts = 0;
        for (let attempt = 1; attempt <= OTP_MAX_ATTEMPTS; attempt += 1) {
            const response = createResponse();
            await verifyOtp({ body: { challengeId, code: "000000" } }, response);
            assert.equal(response.statusCode, 401);
            assert.equal(challenge.attempts, attempt);
        }
        const exhaustedSmsResponse = createResponse();
        await verifyOtp({ body: { challengeId, code: "654321" } }, exhaustedSmsResponse);
        assert.equal(exhaustedSmsResponse.statusCode, 401);

        challenge.expiresAt = new Date(Date.now() - 1);
        const expiredResponse = createResponse();
        await verifyOtp({
            body: { challengeId, code: "654321" }
        }, expiredResponse);
        assert.equal(expiredResponse.statusCode, 401);
    } finally {
        prisma.otpChallenge.findUnique = originalChallengeLookup;
        prisma.otpChallenge.updateMany = originalChallengeUpdate;
    }
});

test("valid email code consumes its hash and prints a fresh hashed SMS code", async () => {
    const originalTransaction = prisma.$transaction;
    const originalChallengeLookup = prisma.otpChallenge.findUnique;
    const originalChallengeUpdate = prisma.otpChallenge.updateMany;
    const originalEmployeeLookup = prisma.employee.findUnique;
    const originalExecuteRaw = prisma.$executeRaw;
    const originalPrintSmsCode = otpDelivery.printSmsCode;
    const challengeId = "d".repeat(64);
    const challengeHash = require("node:crypto")
        .createHash("sha256").update(challengeId).digest("hex");
    const challenge = {
        challengeHash,
        userId: 7,
        emailOtpHash: hashOtp(challengeHash, "email", "123456"),
        smsOtpHash: null,
        attempts: 2,
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        consumedAt: null
    };
    let printedSmsCode;
    prisma.otpChallenge.findUnique = async () => challenge;
    prisma.otpChallenge.updateMany = async ({ where, data }) => {
        assert.equal(where.emailOtpHash, challenge.emailOtpHash);
        assert.equal(where.smsOtpHash, null);
        challenge.emailOtpHash = data.emailOtpHash;
        challenge.smsOtpHash = data.smsOtpHash;
        challenge.attempts = data.attempts;
        challenge.expiresAt = data.expiresAt;
        return { count: 1 };
    };
    prisma.employee.findUnique = async () => ({
        employeeId: 23,
        isActive: true,
        user: { email: "alex@example.com" }
    });
    prisma.$executeRaw = async () => 1;
    prisma.$transaction = async (callback) => callback(prisma);
    otpDelivery.printSmsCode = (email, code) => {
        assert.equal(email, "alex@example.com");
        printedSmsCode = code;
    };

    try {
        const response = createResponse();
        await verifyOtp({ body: { challengeId, code: "123456" } }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(response.body.nextStep, "sms");
        assert.equal(response.body.token, undefined);
        assert.equal(response.cookieValue, undefined);
        assert.equal(challenge.emailOtpHash, null);
        assert.match(challenge.smsOtpHash, /^[a-f0-9]{64}$/);
        assert.equal(challenge.smsOtpHash, hashOtp(challengeHash, "sms", printedSmsCode));
        assert.match(printedSmsCode, /^\d{6}$/);
        assert.equal(challenge.attempts, 0);
        assert.ok(challenge.expiresAt > new Date());
    } finally {
        prisma.$transaction = originalTransaction;
        prisma.otpChallenge.findUnique = originalChallengeLookup;
        prisma.otpChallenge.updateMany = originalChallengeUpdate;
        prisma.employee.findUnique = originalEmployeeLookup;
        prisma.$executeRaw = originalExecuteRaw;
        otpDelivery.printSmsCode = originalPrintSmsCode;
    }
});

test("correct OTP is consumed once and establishes the existing secure session", async () => {
    const originalTransaction = prisma.$transaction;
    const originalChallengeLookup = prisma.otpChallenge.findUnique;
    const originalChallengeUpdate = prisma.otpChallenge.updateMany;
    const originalEmployeeLookup = prisma.employee.findUnique;
    const originalExecuteRaw = prisma.$executeRaw;
    const originalSessionCreate = prisma.session.create;
    const originalExpiredSessionCleanup = prisma.session.deleteMany;
    const challengeId = "b".repeat(64);
    const challengeHash = require("node:crypto")
        .createHash("sha256").update(challengeId).digest("hex");
    const challenge = {
        challengeHash,
        userId: 7,
        emailOtpHash: null,
        smsOtpHash: hashOtp(challengeHash, "sms", "234567"),
        attempts: 0,
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
        consumedAt: null
    };
    prisma.otpChallenge.findUnique = async () => challenge;
    prisma.otpChallenge.updateMany = async ({ data }) => {
        challenge.consumedAt = data.consumedAt;
        return { count: 1 };
    };
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.employee.findUnique = async () => ({ employeeId: 23, isActive: true });
    prisma.$executeRaw = async () => 1;
    prisma.session.create = async ({ data }) => data;
    prisma.session.deleteMany = async () => ({ count: 0 });

    try {
        const response = createResponse();
        await verifyOtp({
            body: { challengeId, code: "234567" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(response.body.message, "Logged in successfully.");
        assert.equal(response.body.tokenType, "Bearer");
        assert.equal(response.body.expiresIn, 3600);
        const tokenPayload = jwt.verify(response.body.token, process.env.JWT_SECRET, {
            algorithms: ["HS256"]
        });
        assert.equal(tokenPayload.sub, "7");
        assert.equal(response.cookieValue.name, SESSION_COOKIE_NAME);
        assert.equal(response.cookieValue.options.httpOnly, true);
        assert.equal(response.cookieValue.options.secure, true);
        assert.ok(challenge.consumedAt);
    } finally {
        prisma.$transaction = originalTransaction;
        prisma.otpChallenge.findUnique = originalChallengeLookup;
        prisma.otpChallenge.updateMany = originalChallengeUpdate;
        prisma.employee.findUnique = originalEmployeeLookup;
        prisma.$executeRaw = originalExecuteRaw;
        prisma.session.create = originalSessionCreate;
        prisma.session.deleteMany = originalExpiredSessionCleanup;
    }
});

test("logout deletes the server-side session and prevents subsequent access", async () => {
    const originalSessionLookup = prisma.session.findUnique;
    const originalSessionDelete = prisma.session.delete;
    const sessionId = "logout-session";
    const sessionHash = hashSessionId(sessionId);
    const token = jwt.sign(
        { sub: "7", sid: sessionHash },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: "1h" }
    );
    let sessionExists = true;
    prisma.session.findUnique = async ({ where }) => where.sessionHash === sessionHash && sessionExists
        ? { userId: 7, expiresAt: new Date(Date.now() + 60_000) }
        : null;
    prisma.session.delete = async ({ where }) => {
        assert.equal(where.sessionHash, sessionHash);
        sessionExists = false;
        return { sessionHash };
    };

    const server = app.listen(0, "127.0.0.1");
    try {
        await once(server, "listening");
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const cookieHeader = `${SESSION_COOKIE_NAME}=${sessionId}`;
        const missingCookie = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST" });
        const logout = await fetch(`${baseUrl}/api/auth/logout`, {
            method: "POST",
            headers: { Cookie: cookieHeader }
        });
        const clearedCookie = logout.headers.get("set-cookie");
        const protectedRequest = await fetch(`${baseUrl}/api/employees/me`, {
            headers: { Cookie: cookieHeader }
        });
        const revokedBearerRequest = await fetch(`${baseUrl}/api/employees/me`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const repeatedLogout = await fetch(`${baseUrl}/api/auth/logout`, {
            method: "POST",
            headers: { Cookie: cookieHeader }
        });

        assert.equal(missingCookie.status, 401);
        assert.equal(logout.status, 200);
        assert.deepEqual(await logout.json(), { message: "Logged out successfully." });
        assert.match(clearedCookie, new RegExp(`${SESSION_COOKIE_NAME}=`));
        assert.match(clearedCookie, /Path=\//i);
        assert.match(clearedCookie, /HttpOnly/i);
        assert.match(clearedCookie, /Secure/i);
        assert.match(clearedCookie, /SameSite=Lax/i);
        assert.equal(protectedRequest.status, 401);
        assert.equal(revokedBearerRequest.status, 401);
        assert.equal(repeatedLogout.status, 401);
    } finally {
        await new Promise((resolve) => server.close(resolve));
        prisma.session.findUnique = originalSessionLookup;
        prisma.session.delete = originalSessionDelete;
    }
});

test("profile access is scoped to the user in the active session", async () => {
    const originalSessionLookup = prisma.session.findUnique;
    const originalEmployeeLookup = prisma.employee.findUnique;
    let employeeQuery;
    prisma.session.findUnique = async () => ({ userId: 7, expiresAt: new Date(Date.now() + 60_000) });
    prisma.employee.findUnique = async (args) => {
        employeeQuery = args;
        return { employeeId: 23, fullName: "Alex Employee", email: "alex@example.com", phone: null };
    };

    const server = app.listen(0, "127.0.0.1");
    try {
        await once(server, "listening");
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const anonymous = await fetch(`${baseUrl}/api/employees/me?employeeId=23`);
        const authenticated = await fetch(`${baseUrl}/api/employees/me?employeeId=23`, {
            headers: { Cookie: `${SESSION_COOKIE_NAME}=active-session` }
        });
        const body = await authenticated.json();
        assert.equal(anonymous.status, 401);
        assert.equal(authenticated.status, 200);
        assert.deepEqual(employeeQuery.where, { userId: 7, deletedAt: null });
        assert.equal(body.employee.employeeId, 23);
    } finally {
        await new Promise((resolve) => server.close(resolve));
        prisma.session.findUnique = originalSessionLookup;
        prisma.employee.findUnique = originalEmployeeLookup;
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
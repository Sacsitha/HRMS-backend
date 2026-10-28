const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "test-secret-with-at-least-32-characters";

const prisma = require("../src/config/prisma");
const { getOwnProfile, validateRegistration } = require("../src/controllers/employeeController");
const { login } = require("../src/controllers/authController");
const authenticate = require("../src/middleware/authenticate");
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

test("stores passwords as salted scrypt hashes", async () => {
    const firstHash = await hashPassword("a-long-password");
    const secondHash = await hashPassword("a-long-password");

    assert.match(firstHash, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    assert.notEqual(firstHash, secondHash);
    assert.equal(firstHash.includes("a-long-password"), false);
    assert.equal(await verifyPassword("a-long-password", firstHash), true);
    assert.equal(await verifyPassword("wrong-password", firstHash), false);
});

test("requires a valid bearer token for profile authentication", () => {
    for (const authorization of [undefined, "Bearer invalid-token"]) {
        const response = createResponse();
        let nextCalled = false;
        const req = {
            get: () => authorization
        };

        authenticate(req, response, () => {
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

test("uses the authenticated user ID, not a requested employee ID, to retrieve the profile", async () => {
    const originalFindUnique = prisma.employee.findUnique;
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

        authenticate(req, response, () => {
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
    }
});

test("profile endpoint rejects anonymous access and ignores another requested employee ID", async () => {
    const originalFindUnique = prisma.employee.findUnique;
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

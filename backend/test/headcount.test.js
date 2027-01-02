
const assert = require("node:assert/strict");
const { before, after, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

const jwtSecret = "headcount-test-secret-with-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);

const state = {
    employeeCount: 0,
    countCalls: 0,
    sessions: new Map(),
    roles: new Map()
};

const prisma = {
    session: {
        async findUnique({ where }) {
            return state.sessions.get(where.sessionHash) || null;
        }
    },
    userRole: {
        async findFirst({ where }) {
            const roleName = state.roles.get(where.userId);
            return where.role.roleName.in.includes(roleName)
                ? { userId: where.userId }
                : null;
        },
        async findMany({ where }) {
            const roleName = state.roles.get(where.userId);
            return roleName ? [{ role: { roleName } }] : [];
        }
    },
    employee: {
        async count() {
            state.countCalls++;
            return state.employeeCount;
        },
        async groupBy() {
            return [];
        },
        async findUnique() {
            return null;
        }
    },
    department: {
        async findMany() {
            return [];
        }
    },
    attendance: {
        async groupBy() {
            return [];
        }
    },
    jobVacancy: {
        async groupBy() {
            return [];
        }
    },
    jobApplication: {
        async groupBy() {
            return [];
        }
    },
    leaveRequest: {
        async groupBy() {
            return [];
        }
    },
    performanceGoal: {
        async groupBy() {
            return [];
        }
    },
    performanceEvaluation: {
        async count() {
            return 0;
        }
    }
};

require.cache[prismaModulePath].exports = prisma;

delete require.cache[require.resolve("../src/controllers/dashboardController")];
delete require.cache[require.resolve("../src/routes/dashboardRoutes")];

const dashboardRoutes = require("../src/routes/dashboardRoutes");

const app = express();
app.use(express.json());
app.use("/api/v1", dashboardRoutes);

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
        await new Promise((resolve) => server.close(resolve));
    }
    require.cache[prismaModulePath].exports = originalPrisma;
});

beforeEach(() => {
    state.employeeCount = 0;
    state.countCalls = 0;
    state.sessions = new Map();
    state.roles = new Map();
});

const createToken = (userId, roleName) => {
    const sessionHash = userId.toString(16).padStart(64, "0");

    state.sessions.set(sessionHash, {
        userId,
        expiresAt: new Date(Date.now() + 60_000)
    });

    state.roles.set(userId, roleName);

    return jwt.sign(
        { sub: String(userId), sid: sessionHash },
        jwtSecret,
        { algorithm: "HS256", expiresIn: 60 }
    );
};

const sendRequest = (token) => {
    const headers = {};
    if (token) {
        headers.authorization = `Bearer ${token}`;
    }

    return fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        method: "GET",
        headers
    });
};

test("counts all employees correctly for dashboard headcount", async () => {
    state.employeeCount = 25;

    const token = createToken(99, "System Admin");
    const response = await sendRequest(token);
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.headcount.totalEmployees, 25);
    assert.equal(state.countCalls, 1);
});

test("returns zero when there are no employees", async () => {
    state.employeeCount = 0;

    const token = createToken(99, "HR Manager");
    const response = await sendRequest(token);
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.headcount.totalEmployees, 0);
    assert.equal(state.countCalls, 1);
});

test("does not calculate headcount for unauthenticated users", async () => {
    const response = await sendRequest(null);

    assert.equal(response.status, 401);
    assert.equal(state.countCalls, 0);
});

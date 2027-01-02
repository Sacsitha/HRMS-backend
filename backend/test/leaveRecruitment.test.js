const assert = require("node:assert/strict");
const { before, after, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

const jwtSecret = "leave-recruitment-test-secret-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);

const state = {
    employeeCount: 0,
    leaveGroups: [],
    vacancyGroups: [],
    applicationGroups: [],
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
    leaveRequest: {
        async groupBy() {
            return state.leaveGroups;
        }
    },
    jobVacancy: {
        async groupBy() {
            return state.vacancyGroups;
        }
    },
    jobApplication: {
        async groupBy() {
            return state.applicationGroups;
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
    state.leaveGroups = [];
    state.vacancyGroups = [];
    state.applicationGroups = [];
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

const sendRequest = async (token) => {
    return fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        method: "GET",
        headers: {
            authorization: `Bearer ${token}`
        }
    });
};

test("calculates leave request counts by status", async () => {
    state.leaveGroups = [
        { status: "PENDING", _count: { _all: 5 } },
        { status: "APPROVED", _count: { _all: 8 } },
        { status: "REJECTED", _count: { _all: 2 } }
    ];

    const token = createToken(101, "HR Manager");
    const response = await sendRequest(token);
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.leave.total, 15);
    assert.equal(result.data.leave.pending, 5);
    assert.equal(result.data.leave.approved, 8);
    assert.equal(result.data.leave.rejected, 2);
});

test("calculates vacancy counts by status", async () => {
    state.vacancyGroups = [
        { status: "Open", _count: { _all: 4 } },
        { status: "Closed", _count: { _all: 3 } },
        { status: "Draft", _count: { _all: 2 } }
    ];

    const token = createToken(102, "System Admin");
    const response = await sendRequest(token);
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.recruitment.vacancies.total, 9);
    assert.equal(result.data.recruitment.vacancies.open, 4);
    assert.equal(result.data.recruitment.vacancies.closed, 3);
    assert.equal(result.data.recruitment.vacancies.draft, 2);
});

test("calculates applicant counts by status", async () => {
    state.applicationGroups = [
        { status: "APPLIED", _count: { _all: 10 } },
        { status: "SHORTLISTED", _count: { _all: 4 } },
        { status: "REJECTED", _count: { _all: 3 } }
    ];

    const token = createToken(103, "HR Manager");
    const response = await sendRequest(token);
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.recruitment.applicants.total, 17);
    assert.equal(result.data.recruitment.applicants.countingMethod, "JobApplication records");
    assert.equal(result.data.recruitment.applicants.byStatus.APPLIED, 10);
    assert.equal(result.data.recruitment.applicants.byStatus.SHORTLISTED, 4);
    assert.equal(result.data.recruitment.applicants.byStatus.REJECTED, 3);
});

test("returns zero counts when no leave or recruitment records exist", async () => {
    const token = createToken(104, "System Admin");
    const response = await sendRequest(token);
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.leave.total, 0);
    assert.equal(result.data.recruitment.vacancies.total, 0);
    assert.equal(result.data.recruitment.applicants.total, 0);
});
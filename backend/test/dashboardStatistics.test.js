const assert = require("node:assert/strict");
const { before, after, beforeEach, test } = require("node:test");
const jwt = require("jsonwebtoken");

const jwtSecret = "statistics-test-secret-with-at-least-32-bytes";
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

const prismaMock = {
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
        }
    },
    employee: {
        async count() {
            return state.employeeCount;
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
    }
};

require.cache[prismaModulePath].exports = prismaMock;

for (const modulePath of [
    "../src/controllers/dashboardController",
    "../src/routes/dashboardRoutes",
    "../src/app"
]) {
    delete require.cache[require.resolve(modulePath)];
}

const app = require("../src/app");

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

const createToken = (userId) => {
    const sessionHash = userId.toString(16).padStart(64, "0");

    state.sessions.set(sessionHash, {
        userId,
        expiresAt: new Date(Date.now() + 60_000)
    });

    state.roles.set(userId, "HR Manager");

    return jwt.sign(
        { sub: String(userId), sid: sessionHash },
        jwtSecret,
        { algorithm: "HS256", expiresIn: 60 }
    );
};

const requestDashboard = async () => {
    const token = createToken(201);

    return fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: {
            authorization: `Bearer ${token}`
        }
    });
};

test("calculates dashboard statistics correctly using sample data", async () => {
    state.employeeCount = 24;

    state.leaveGroups = [
        { status: "PENDING", _count: { _all: 5 } },
        { status: "APPROVED", _count: { _all: 8 } },
        { status: "REJECTED", _count: { _all: 1 } }
    ];

    state.vacancyGroups = [
        { status: "Open", _count: { _all: 4 } },
        { status: "Closed", _count: { _all: 2 } },
        { status: "Draft", _count: { _all: 1 } }
    ];

    state.applicationGroups = [
        { status: "Submitted", _count: { _all: 9 } },
        { status: "Screening", _count: { _all: 3 } },
        { status: "Rejected", _count: { _all: 2 } }
    ];

    const response = await requestDashboard();
    const result = await response.json();

    assert.equal(response.status, 200);

    assert.equal(result.data.headcount.totalEmployees, 24);

    assert.equal(result.data.leave.total, 14);
    assert.equal(result.data.leave.pending, 5);
    assert.equal(result.data.leave.approved, 8);
    assert.equal(result.data.leave.rejected, 1);

    assert.equal(result.data.recruitment.vacancies.total, 7);
    assert.equal(result.data.recruitment.vacancies.open, 4);
    assert.equal(result.data.recruitment.vacancies.closed, 2);
    assert.equal(result.data.recruitment.vacancies.draft, 1);

    assert.equal(result.data.recruitment.applicants.total, 14);
    assert.equal(result.data.recruitment.applicants.byStatus.Submitted, 9);
    assert.equal(result.data.recruitment.applicants.byStatus.Screening, 3);
    assert.equal(result.data.recruitment.applicants.byStatus.Rejected, 2);
});

test("calculates zero statistics when sample data is empty", async () => {
    const response = await requestDashboard();
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.headcount.totalEmployees, 0);
    assert.equal(result.data.leave.total, 0);
    assert.equal(result.data.recruitment.vacancies.total, 0);
    assert.equal(result.data.recruitment.applicants.total, 0);
});
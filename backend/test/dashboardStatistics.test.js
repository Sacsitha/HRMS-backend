const assert = require("node:assert/strict");
const { before, after, beforeEach, test } = require("node:test");
const jwt = require("jsonwebtoken");

const jwtSecret = "statistics-test-secret-with-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);

const state = {
    employeeCount: 0,
    employeeStatusGroups: [],
    departments: [],
    leaveGroups: [],
    vacancyGroups: [],
    applicationGroups: [],
    attendanceGroups: [],
    sessions: new Map(),
    roles: new Map(),
    queries: []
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
        },
        async findMany({ where }) {
            const roleName = state.roles.get(where.userId);
            return roleName ? [{ role: { roleName } }] : [];
        }
    },
    employee: {
        async count(query) {
            state.queries.push({ model: "employee", query });
            return state.employeeCount;
        },
        async groupBy() {
            return state.employeeStatusGroups;
        },
        async findUnique() {
            return null;
        }
    },
    department: {
        async findMany() {
            return state.departments;
        }
    },
    attendance: {
        async groupBy() {
            return state.attendanceGroups;
        }
    },
    leaveRequest: {
        async groupBy(query) {
            state.queries.push({ model: "leaveRequest", query });
            return state.leaveGroups;
        }
    },
    jobVacancy: {
        async groupBy(query) {
            state.queries.push({ model: "jobVacancy", query });
            return state.vacancyGroups;
        }
    },
    jobApplication: {
        async groupBy(query) {
            state.queries.push({ model: "jobApplication", query });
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
    state.employeeStatusGroups = [];
    state.departments = [];
    state.leaveGroups = [];
    state.vacancyGroups = [];
    state.applicationGroups = [];
    state.attendanceGroups = [];
    state.sessions = new Map();
    state.roles = new Map();
    state.queries = [];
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

const requestDashboard = async (query = "") => {
    const token = createToken(201);

    return fetch(`${baseUrl}/api/v1/dashboard/summary${query}`, {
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

test("applies supported date and department filters to dashboard aggregates", async () => {
    const response = await requestDashboard(
        "?from=2026-01-01&to=2026-01-31&departmentId=2"
    );

    assert.equal(response.status, 200);
    const queriesByModel = Object.fromEntries(
        state.queries.map(({ model, query }) => [model, query])
    );
    assert.deepEqual(queriesByModel.jobVacancy.where, {
        departmentId: 2,
        publishedAt: {
            gte: new Date("2026-01-01T00:00:00.000Z"),
            lte: new Date("2026-01-31T23:59:59.999Z")
        }
    });
    assert.deepEqual(queriesByModel.jobApplication.where, {
        vacancy: { is: { departmentId: 2 } },
        applicationDate: {
            gte: new Date("2026-01-01T00:00:00.000Z"),
            lte: new Date("2026-01-31T23:59:59.999Z")
        }
    });
    assert.deepEqual(queriesByModel.leaveRequest.where, {
        startDate: { lte: new Date("2026-01-31T23:59:59.999Z") },
        endDate: { gte: new Date("2026-01-01T00:00:00.000Z") },
        employee: { is: { departmentId: 2 } }
    });
    assert.ok(state.queries.some(
        ({ model, query }) => model === "employee" && query.where.departmentId === 2
    ));
});

test("rejects unsupported dashboard filters before querying Prisma", async () => {
    const response = await requestDashboard("?status=Open");
    const result = await response.json();

    assert.equal(response.status, 400);
    assert.equal(result.error.code, "INVALID_FILTERS");
    assert.deepEqual(state.queries, []);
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
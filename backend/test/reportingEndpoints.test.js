
const assert = require("node:assert/strict");
const { before, after, beforeEach, test } = require("node:test");
const jwt = require("jsonwebtoken");

const jwtSecret = "report-endpoints-test-secret-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);

const state = {
    employees: [],
    vacancies: [],
    applications: [],
    leaveRequests: [],
    sessions: new Map(),
    roles: new Map(),
    queries: []
};

const recordsFor = (model) => state[{
    employee: "employees",
    jobVacancy: "vacancies",
    jobApplication: "applications",
    leaveRequest: "leaveRequests"
}[model]];
const groupByStatus = (model) => {
    const counts = new Map();
    for (const record of recordsFor(model)) {
        counts.set(record.status, (counts.get(record.status) || 0) + 1);
    }
    return [...counts].map(([status, count]) => ({
        status,
        _count: { _all: count }
    }));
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
        async findMany(query) {
            state.queries.push({ model: "employee", query });
            return state.employees.slice(query.skip, query.skip + query.take);
        },
        async count() {
            return state.employees.length;
        }
    },

    jobVacancy: {
        async findMany(query) {
            state.queries.push({ model: "jobVacancy", query });
            return state.vacancies.slice(query.skip, query.skip + query.take);
        },
        async count() {
            return state.vacancies.length;
        },
        async groupBy() {
            return groupByStatus("jobVacancy");
        }
    },

    jobApplication: {
        async findMany(query) {
            state.queries.push({ model: "jobApplication", query });
            return state.applications.slice(query.skip, query.skip + query.take);
        },
        async count() {
            return state.applications.length;
        },
        async groupBy() {
            return groupByStatus("jobApplication");
        }
    },

    leaveRequest: {
        async findMany(query) {
            state.queries.push({ model: "leaveRequest", query });
            return state.leaveRequests.slice(query.skip, query.skip + query.take);
        },
        async count() {
            return state.leaveRequests.length;
        },
        async groupBy() {
            return groupByStatus("leaveRequest");
        }
    }
};

require.cache[prismaModulePath].exports = prismaMock;

for (const modulePath of [
    "../src/controllers/reportController",
    "../src/routes/reportRoutes",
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
    state.employees = [];
    state.vacancies = [];
    state.applications = [];
    state.leaveRequests = [];
    state.sessions = new Map();
    state.roles = new Map();
    state.queries = [];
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

const requestAs = async (path, roleName, userId = 301) => {
    const token = createToken(userId, roleName);

    return fetch(`${baseUrl}/api/v1${path}`, {
        headers: {
            authorization: `Bearer ${token}`
        }
    });
};

test("creates and retrieves employee report endpoint", async () => {
    state.employees = [
        { employeeId: 1 },
        { employeeId: 2 },
        { employeeId: 3 }
    ];

    const response = await requestAs(
        "/reports/employees",
        "HR Manager"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.success, true);
    assert.equal(result.data.total, 3);
    assert.equal(result.data.employees.length, 3);
    assert.deepEqual(state.queries[0].query.orderBy, {
        employeeId: "asc"
    });
});

test("creates and retrieves vacancy report endpoint", async () => {
    state.vacancies = [
        { vacancyId: 1, status: "Open" },
        { vacancyId: 2, status: "Closed" },
        { vacancyId: 3, status: "Open" }
    ];

    const response = await requestAs(
        "/reports/vacancies",
        "Recruiter"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.total, 3);
    assert.equal(result.data.vacancies.length, 3);
    assert.deepEqual(result.data.byStatus, {
        Draft: 0,
        Open: 2,
        Closed: 1
    });
});

test("creates and retrieves application report endpoint", async () => {
    state.applications = [
        { applicationId: 1, status: "Submitted" },
        { applicationId: 2, status: "Screening" },
        { applicationId: 3, status: "Submitted" }
    ];

    const response = await requestAs(
        "/reports/applications",
        "Recruiter"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.total, 3);
    assert.equal(result.data.applications.length, 3);
    assert.deepEqual(result.data.byStatus, {
        Submitted: 2,
        Screening: 1,
        Shortlisted: 0,
        Interview: 0,
        Rejected: 0,
        Selected: 0
    });
});

test("creates and retrieves leave request report endpoint", async () => {
    state.leaveRequests = [
        { id: 1, status: "PENDING" },
        { id: 2, status: "APPROVED" },
        { id: 3, status: "PENDING" }
    ];

    const response = await requestAs(
        "/reports/leave-requests",
        "HR Manager"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.total, 3);
    assert.equal(result.data.leaveRequests.length, 3);
    assert.deepEqual(result.data.byStatus, {
        PENDING: 2,
        APPROVED: 1,
        REJECTED: 0
    });
});

test("rejects unauthenticated reporting requests", async () => {
    const response = await fetch(
        `${baseUrl}/api/v1/reports/employees`
    );

    assert.equal(response.status, 401);
    assert.equal(state.queries.length, 0);
});
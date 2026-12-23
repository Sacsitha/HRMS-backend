
const assert = require("node:assert/strict");
const { before, after, beforeEach, test } = require("node:test");
const jwt = require("jsonwebtoken");

const jwtSecret = "report-filters-test-secret-at-least-32-bytes";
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
const groupByStatus = (model, where = {}) => {
    const counts = new Map();
    for (const record of recordsFor(model)) {
        if (where.status && record.status !== where.status) {
            continue;
        }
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
        async groupBy({ where }) {
            return groupByStatus("jobVacancy", where);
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
        async groupBy({ where }) {
            return groupByStatus("jobApplication", where);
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
        async groupBy({ where }) {
            return groupByStatus("leaveRequest", where);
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

const requestAs = async (path, roleName, query = "", userId = 401) => {
    const token = createToken(userId, roleName);

    return fetch(`${baseUrl}/api/v1${path}${query}`, {
        headers: {
            authorization: `Bearer ${token}`
        }
    });
};

const assertInvalidFilters = async (response) => {
    const result = await response.json();

    assert.equal(response.status, 400);
    assert.match(JSON.stringify(result), /INVALID_FILTERS/);
    assert.equal(state.queries.length, 0);
};

test("applies date, status and department filters to vacancy reports", async () => {
    const response = await requestAs(
        "/reports/vacancies",
        "Recruiter",
        "?from=2026-01-01&to=2026-01-31&status=Open&departmentId=2"
    );

    assert.equal(response.status, 200);
    assert.equal(state.queries.length, 1);

    const where = state.queries[0].query.where;

    assert.equal(where.status, "Open");
    assert.equal(where.departmentId, 2);
    assert.equal(
        where.publishedAt.gte.toISOString(),
        "2026-01-01T00:00:00.000Z"
    );
    assert.equal(
        where.publishedAt.lte.toISOString(),
        "2026-01-31T23:59:59.999Z"
    );
});

test("applies date, status and department filters to application reports", async () => {
    const response = await requestAs(
        "/reports/applications",
        "Recruiter",
        "?from=2026-02-01&to=2026-02-28&status=Submitted&departmentId=3"
    );

    assert.equal(response.status, 200);
    assert.equal(state.queries.length, 1);

    const where = state.queries[0].query.where;

    assert.equal(where.status, "Submitted");
    assert.equal(where.vacancy.is.departmentId, 3);
    assert.equal(
        where.applicationDate.gte.toISOString(),
        "2026-02-01T00:00:00.000Z"
    );
    assert.equal(
        where.applicationDate.lte.toISOString(),
        "2026-02-28T23:59:59.999Z"
    );
});

test("applies date and status filters to leave request reports", async () => {
    const response = await requestAs(
        "/reports/leave-requests",
        "HR Manager",
        "?from=2026-03-01&to=2026-03-31&status=APPROVED"
    );

    assert.equal(response.status, 200);
    assert.equal(state.queries.length, 1);

    const where = state.queries[0].query.where;

    assert.equal(where.status, "APPROVED");
    assert.equal(
        where.startDate.lte.toISOString(),
        "2026-03-31T23:59:59.999Z"
    );
    assert.equal(
        where.endDate.gte.toISOString(),
        "2026-03-01T00:00:00.000Z"
    );
});

test("rejects invalid date formats", async () => {
    const response = await requestAs(
        "/reports/vacancies",
        "Recruiter",
        "?from=01-01-2026"
    );

    await assertInvalidFilters(response);
});

test("rejects impossible calendar dates", async () => {
    const response = await requestAs(
        "/reports/vacancies",
        "Recruiter",
        "?from=2026-02-30"
    );

    await assertInvalidFilters(response);
});

test("rejects a from date later than the to date", async () => {
    const response = await requestAs(
        "/reports/vacancies",
        "Recruiter",
        "?from=2026-02-20&to=2026-02-10"
    );

    await assertInvalidFilters(response);
});

test("rejects an unsupported vacancy status", async () => {
    const response = await requestAs(
        "/reports/vacancies",
        "Recruiter",
        "?status=Pending"
    );

    await assertInvalidFilters(response);
});

test("rejects an invalid department ID", async () => {
    const response = await requestAs(
        "/reports/vacancies",
        "Recruiter",
        "?departmentId=-2"
    );

    await assertInvalidFilters(response);
});

test("rejects department filter for leave request reports", async () => {
    const response = await requestAs(
        "/reports/leave-requests",
        "HR Manager",
        "?departmentId=2"
    );

    await assertInvalidFilters(response);
});

test("rejects unsupported filters for employee reports", async () => {
    const response = await requestAs(
        "/reports/employees",
        "HR Manager",
        "?status=Open"
    );

    await assertInvalidFilters(response);
});

test("paginates reports while retaining the full filtered total and status counts", async () => {
    state.vacancies = [
        { vacancyId: 1, status: "Open" },
        { vacancyId: 2, status: "Closed" },
        { vacancyId: 3, status: "Open" }
    ];

    const response = await requestAs(
        "/reports/vacancies",
        "Recruiter",
        "?page=2&pageSize=1"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.total, 3);
    assert.deepEqual(result.data.vacancies, [{ vacancyId: 2, status: "Closed" }]);
    assert.deepEqual(result.data.byStatus, { Draft: 0, Open: 2, Closed: 1 });
    assert.deepEqual(result.data.pagination, {
        page: 2,
        pageSize: 1,
        totalPages: 3
    });
    assert.equal(state.queries[0].query.skip, 1);
    assert.equal(state.queries[0].query.take, 1);
});

test("rejects invalid pagination without querying Prisma", async () => {
    const response = await requestAs(
        "/reports/employees",
        "HR Manager",
        "?page=0&pageSize=101"
    );

    await assertInvalidFilters(response);
});

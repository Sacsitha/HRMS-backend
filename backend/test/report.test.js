const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const jwt = require("jsonwebtoken");

const jwtSecret = "report-test-jwt-secret-with-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);

const state = {
    records: new Map(),
    sessions: new Map(),
    roles: new Map(),
    failureModel: null,
    authorizationFailure: false,
    queries: []
};

const createFindMany = (model) => async (query) => {
    state.queries.push({ model, query });
    if (state.failureModel === model) {
        throw new Error("Database unavailable");
    }
    return state.records.get(model) || [];
};
const getRecords = (model) => state.records.get(model) || [];
const createCount = (model) => async () => getRecords(model).length;
const createGroupBy = (model) => async () => {
    const counts = new Map();
    for (const record of getRecords(model)) {
        counts.set(record.status, (counts.get(record.status) || 0) + 1);
    }
    return [...counts].map(([status, count]) => ({
        status,
        _count: { _all: count }
    }));
};

const prismaMock = {
    employee: {
        findMany: createFindMany("employee"),
        count: createCount("employee")
    },
    jobVacancy: {
        findMany: createFindMany("jobVacancy"),
        count: createCount("jobVacancy"),
        groupBy: createGroupBy("jobVacancy")
    },
    jobApplication: {
        findMany: createFindMany("jobApplication"),
        count: createCount("jobApplication"),
        groupBy: createGroupBy("jobApplication")
    },
    leaveRequest: {
        findMany: createFindMany("leaveRequest"),
        count: createCount("leaveRequest"),
        groupBy: createGroupBy("leaveRequest")
    },
    session: {
        async findUnique({ where }) {
            return state.sessions.get(where.sessionHash) || null;
        }
    },
    userRole: {
        async findFirst({ where }) {
            if (state.authorizationFailure) {
                throw new Error("Authorization storage unavailable");
            }
            return where.role.roleName.in.includes(state.roles.get(where.userId))
                ? { userId: where.userId }
                : null;
        }
    }
};

require.cache[prismaModulePath].exports = prismaMock;
for (const modulePath of [
    "../src/controllers/authController",
    "../src/controllers/dashboardController",
    "../src/controllers/reportController",
    "../src/routes/authRoutes",
    "../src/routes/dashboardRoutes",
    "../src/routes/reportRoutes",
    "../src/routes/roleRoutes",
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
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
    require.cache[prismaModulePath].exports = originalPrisma;
});

beforeEach(() => {
    state.records = new Map();
    state.sessions = new Map();
    state.roles = new Map();
    state.failureModel = null;
    state.authorizationFailure = false;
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

const requestAs = (path, roleName, params = {}) => {
    const token = createToken(7, roleName);
    const query = new URLSearchParams(params);
    const url = `${baseUrl}${path}${query.size ? `?${query}` : ""}`;
    return fetch(url, {
        headers: { authorization: `Bearer ${token}` }
    });
};

test("keeps the employee report output and query unchanged", async () => {
    state.records.set("employee", [{ employeeId: 2 }, { employeeId: 5 }]);

    const response = await requestAs("/api/v1/reports/employees", "HR Manager");
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(result.data, {
        total: 2,
        employees: [{ employeeId: 2 }, { employeeId: 5 }],
        pagination: {
            page: 1,
            pageSize: 50,
            totalPages: 1
        }
    });
    assert.deepEqual(state.queries[0], {
        model: "employee",
        query: {
            where: {},
            select: { employeeId: true },
            orderBy: { employeeId: "asc" },
            skip: 0,
            take: 50
        }
    });
});

test("filters vacancy reports by actual status, department, and published date", async () => {
    state.records.set("jobVacancy", [{
        vacancyId: 8,
        departmentId: 4,
        positionId: null,
        jobTitle: "Analyst",
        status: "Open",
        publishedAt: new Date("2025-03-31T23:59:59.999Z")
    }]);

    const response = await requestAs("/api/v1/reports/vacancies", "Recruiter", {
        status: "Open",
        departmentId: "4",
        from: "2025-03-01",
        to: "2025-03-31"
    });
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.total, 1);
    assert.equal(result.data.vacancies[0].vacancyId, 8);
    assert.deepEqual(result.data.byStatus, {
        Draft: 0,
        Open: 1,
        Closed: 0
    });
    assert.deepEqual(state.queries[0].query.where, {
        status: "Open",
        departmentId: 4,
        publishedAt: {
            gte: new Date("2025-03-01T00:00:00.000Z"),
            lte: new Date("2025-03-31T23:59:59.999Z")
        }
    });
});

test("filters job applications through their vacancy department and application date", async () => {
    state.records.set("jobApplication", [{
        applicationId: 3,
        candidateId: 11,
        vacancyId: 8,
        applicationDate: new Date("2025-03-01T00:00:00.000Z"),
        status: "Submitted"
    }]);

    const response = await requestAs("/api/v1/reports/applications", "Recruiter", {
        status: "Submitted",
        departmentId: "4",
        from: "2025-03-01",
        to: "2025-03-31"
    });
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.total, 1);
    assert.equal(result.data.applications[0].applicationId, 3);
    assert.deepEqual(result.data.byStatus, {
        Submitted: 1,
        Screening: 0,
        Shortlisted: 0,
        Interview: 0,
        Rejected: 0,
        Selected: 0
    });
    assert.deepEqual(state.queries[0].query.where, {
        status: "Submitted",
        vacancy: { is: { departmentId: 4 } },
        applicationDate: {
            gte: new Date("2025-03-01T00:00:00.000Z"),
            lte: new Date("2025-03-31T23:59:59.999Z")
        }
    });
});

test("filters leave requests by status and overlapping request dates without employee details", async () => {
    state.records.set("leaveRequest", [{
        id: 2,
        leaveTypeId: 1,
        startDate: new Date("2025-03-30T00:00:00.000Z"),
        endDate: new Date("2025-04-04T00:00:00.000Z"),
        totalDays: 4,
        status: "APPROVED",
        createdAt: new Date("2025-03-01T00:00:00.000Z")
    }]);

    const response = await requestAs("/api/v1/reports/leave-requests", "HR Manager", {
        status: "APPROVED",
        from: "2025-04-01",
        to: "2025-04-02"
    });
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.total, 1);
    assert.equal(result.data.leaveRequests[0].id, 2);
    assert.deepEqual(result.data.byStatus, {
        PENDING: 0,
        APPROVED: 1,
        REJECTED: 0
    });
    assert.equal("employeeId" in result.data.leaveRequests[0], false);
    assert.equal("reason" in result.data.leaveRequests[0], false);
    assert.deepEqual(state.queries[0].query.where, {
        status: "APPROVED",
        startDate: { lte: new Date("2025-04-02T23:59:59.999Z") },
        endDate: { gte: new Date("2025-04-01T00:00:00.000Z") }
    });
});

test("reports empty results with a zero total for all report datasets", async () => {
    for (const [path, role, key, statuses] of [
        ["/api/v1/reports/employees", "HR Manager", "employees", null],
        ["/api/v1/reports/vacancies", "Recruiter", "vacancies", {
            Draft: 0,
            Open: 0,
            Closed: 0
        }],
        ["/api/v1/reports/applications", "Recruiter", "applications", {
            Submitted: 0,
            Screening: 0,
            Shortlisted: 0,
            Interview: 0,
            Rejected: 0,
            Selected: 0
        }],
        ["/api/v1/reports/leave-requests", "HR Manager", "leaveRequests", {
            PENDING: 0,
            APPROVED: 0,
            REJECTED: 0
        }]
    ]) {
        const response = await requestAs(path, role);
        const result = await response.json();

        assert.equal(response.status, 200);
        assert.equal(result.data.total, 0);
        assert.deepEqual(result.data[key], []);
        if (statuses) {
            assert.deepEqual(result.data.byStatus, statuses);
        }
    }
});

for (const [path, model, role] of [
    ["/api/v1/reports/employees", "employee", "HR Manager"],
    ["/api/v1/reports/vacancies", "jobVacancy", "Recruiter"],
    ["/api/v1/reports/applications", "jobApplication", "Recruiter"],
    ["/api/v1/reports/leave-requests", "leaveRequest", "HR Manager"]
]) {
    test(`returns a safe server error when the ${model} report query fails`, async () => {
        state.failureModel = model;

        const response = await requestAs(path, role);
        const result = await response.json();

        assert.equal(response.status, 500);
        assert.equal(result.error.code, "INTERNAL_SERVER_ERROR");
        assert.equal(JSON.stringify(result).includes("Database unavailable"), false);
    });
}

for (const [path, params] of [
    ["/api/v1/reports/vacancies", { status: "INVALID" }],
    ["/api/v1/reports/applications", { departmentId: "0" }],
    ["/api/v1/reports/leave-requests", { from: "2025-02-30" }],
    ["/api/v1/reports/vacancies", { from: "2025-04-01", to: "2025-03-01" }],
    ["/api/v1/reports/employees", { status: "Open" }],
    ["/api/v1/reports/leave-requests", { departmentId: "3" }]
]) {
    test(`rejects invalid filters for ${path}`, async () => {
        const response = await requestAs(
            path,
            path.includes("vacancies") || path.includes("applications")
                ? "Recruiter"
                : "HR Manager",
            params
        );
        const result = await response.json();

        assert.equal(response.status, 400);
        assert.equal(result.error.code, "INVALID_FILTERS");
        assert.equal(state.queries.length, 0);
    });
}

test("rejects unauthenticated report requests", async () => {
    const response = await fetch(`${baseUrl}/api/v1/reports/vacancies`);

    assert.equal(response.status, 401);
    assert.equal(state.queries.length, 0);
});

test("denies Employee access to reports and Recruiter access to employee and leave reports", async () => {
    for (const [path, role] of [
        ["/api/v1/reports/employees", "Employee"],
        ["/api/v1/reports/leave-requests", "Recruiter"]
    ]) {
        const response = await requestAs(path, role);
        assert.equal(response.status, 403);
    }
    assert.equal(state.queries.length, 0);
});

test("returns an error when report role authorization storage fails", async () => {
    state.authorizationFailure = true;

    const response = await requestAs("/api/v1/reports/vacancies", "Recruiter");
    const result = await response.json();

    assert.equal(response.status, 500);
    assert.equal(result.error, "Unable to authorize request.");
    assert.equal(state.queries.length, 0);
});

test("allows HR Manager and System Admin on all report datasets", async () => {
    for (const role of ["HR Manager", "System Admin"]) {
        for (const path of [
            "/api/v1/reports/employees",
            "/api/v1/reports/vacancies",
            "/api/v1/reports/applications",
            "/api/v1/reports/leave-requests"
        ]) {
            const response = await requestAs(path, role);
            assert.equal(response.status, 200);
        }
    }
});

test("allows Recruiters to access only recruitment reports", async () => {
    for (const path of [
        "/api/v1/reports/vacancies",
        "/api/v1/reports/applications"
    ]) {
        const response = await requestAs(path, "Recruiter");
        assert.equal(response.status, 200);
    }
});

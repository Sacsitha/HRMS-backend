const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const jwt = require("jsonwebtoken");

const jwtSecret = "unit-test-jwt-secret-with-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);

const state = {
    employeeCount: 0,
    employees: [],
    employeeStatusGroups: [],
    departments: [],
    vacancyGroups: [],
    applicationGroups: [],
    leaveGroups: [],
    attendanceGroups: [],
    goalGroups: [],
    evaluationCount: 0,
    personalEmployee: null,
    sessions: new Map(),
    roles: new Map(),
    authorizationCalls: 0,
    failure: null,
    failureModel: null,
    queries: []
};

const prismaMock = {
    employee: {
        async count(query) {
            state.queries.push({ model: "employee", method: "count" });
            if (state.failure && state.failureModel === "employee") {
                throw state.failure;
            }
            return state.employeeCount || (query ? state.employees.length : 0);
        },
        async groupBy() {
            if (state.failure && state.failureModel === "employee") {
                throw state.failure;
            }
            return state.employeeStatusGroups;
        },
        async findUnique() {
            return state.personalEmployee;
        },
        async findMany(query) {
            state.queries.push({ model: "employee", method: "findMany", query });
            if (state.failure && state.failureModel === "employeeReport") {
                throw state.failure;
            }
            return state.employees;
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
    performanceGoal: {
        async groupBy() {
            return state.goalGroups;
        }
    },
    performanceEvaluation: {
        async count() {
            return state.evaluationCount;
        }
    },
    jobVacancy: {
        async groupBy(query) {
            state.queries.push({ model: "jobVacancy", method: "groupBy", query });
            if (state.failure && state.failureModel === "jobVacancy") {
                throw state.failure;
            }
            return state.vacancyGroups;
        }
    },
    jobApplication: {
        async groupBy(query) {
            state.queries.push({ model: "jobApplication", method: "groupBy", query });
            if (state.failure && state.failureModel === "jobApplication") {
                throw state.failure;
            }
            return state.applicationGroups;
        }
    },
    leaveRequest: {
        async groupBy(query) {
            state.queries.push({ model: "leaveRequest", method: "groupBy", query });
            if (state.failure && state.failureModel === "leaveRequest") {
                throw state.failure;
            }
            return state.leaveGroups;
        }
    },
    session: {
        async findUnique({ where }) {
            if (state.failure && state.failureModel === "session") {
                throw state.failure;
            }
            return state.sessions.get(where.sessionHash) || null;
        }
    },
    userRole: {
        async findFirst({ where }) {
            state.authorizationCalls += 1;
            if (state.failure && state.failureModel === "authorization") {
                throw state.failure;
            }
            const roleName = state.roles.get(where.userId);
            return where.role.roleName.in.includes(roleName)
                ? { userId: where.userId }
                : null;
        },
        async findMany({ where }) {
            const roleName = state.roles.get(where.userId);
            return roleName ? [{ role: { roleName } }] : [];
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
    state.employeeCount = 0;
    state.employees = [];
    state.employeeStatusGroups = [];
    state.departments = [];
    state.vacancyGroups = [];
    state.applicationGroups = [];
    state.leaveGroups = [];
    state.attendanceGroups = [];
    state.goalGroups = [];
    state.evaluationCount = 0;
    state.personalEmployee = null;
    state.sessions = new Map();
    state.roles = new Map();
    state.authorizationCalls = 0;
    state.failure = null;
    state.failureModel = null;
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

const requestAs = (path, roleName, userId = 7) => {
    const token = createToken(userId, roleName);
    return fetch(`${baseUrl}${path}`, {
        headers: { authorization: `Bearer ${token}` }
    });
};

test("returns database-backed headcount, recruitment, leave, and attendance metrics", async () => {
    state.employeeCount = 24;
    state.employeeStatusGroups = [
        { isActive: true, _count: { _all: 20 } },
        { isActive: false, _count: { _all: 4 } }
    ];
    state.departments = [
        { departmentId: 2, name: "Engineering", _count: { employees: 8 } }
    ];
    state.attendanceGroups = [
        { status: "PRESENT", _count: { _all: 6 } },
        { status: "ABSENT", _count: { _all: 2 } }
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
    state.leaveGroups = [
        { status: "PENDING", _count: { _all: 5 } },
        { status: "APPROVED", _count: { _all: 8 } },
        { status: "REJECTED", _count: { _all: 1 } }
    ];

    const response = await requestAs(
        "/api/v1/dashboard/summary",
        "HR Manager"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.headcount.totalEmployees, 24);
    assert.equal(result.data.headcount.activeEmployees, 20);
    assert.equal(result.data.headcount.inactiveEmployees, 4);
    assert.deepEqual(result.data.headcount.byDepartment, [
        { departmentId: 2, name: "Engineering", totalEmployees: 8 }
    ]);
    assert.equal(result.data.attendance.records, 8);
    assert.equal(result.data.attendance.present, 6);
    assert.equal(result.data.attendance.absent, 2);
    assert.deepEqual(result.data.leave, {
        total: 14,
        pending: 5,
        approved: 8,
        rejected: 1
    });
    assert.equal(result.data.recruitment.vacancies.total, 7);
    assert.deepEqual(result.data.recruitment.vacancies.byStatus, {
        Open: 4,
        Closed: 2,
        Draft: 1
    });
    assert.equal(result.data.recruitment.applicants.total, 14);
    assert.deepEqual(result.data.recruitment.applicants.byStatus, {
        Submitted: 9,
        Screening: 3,
        Rejected: 2
    });
    assert.deepEqual(state.queries, [
        { model: "employee", method: "count" },
        {
            model: "jobVacancy",
            method: "groupBy",
            query: { by: ["status"], where: {}, _count: { _all: true } }
        },
        {
            model: "jobApplication",
            method: "groupBy",
            query: { by: ["status"], where: {}, _count: { _all: true } }
        },
        {
            model: "leaveRequest",
            method: "groupBy",
            query: { by: ["status"], where: {}, _count: { _all: true } }
        }
    ]);
});

test("allows a database-authorized System Administrator", async () => {
    const response = await requestAs(
        "/api/v1/dashboard/summary",
        "System Admin"
    );

    assert.equal(response.status, 200);
});

test("rejects unauthenticated requests before querying summary data", async () => {
    const response = await fetch(`${baseUrl}/api/v1/dashboard/summary`);

    assert.equal(response.status, 401);
    assert.equal(state.queries.length, 0);
});

test("rejects a user-selected role header without a signed token", async () => {
    const response = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: { "x-test-user": "system-admin" }
    });

    assert.equal(response.status, 401);
    assert.equal(state.queries.length, 0);
});

test("returns only personal dashboard data to employees", async () => {
    state.personalEmployee = {
        employeeId: 12,
        fullName: "Casey Employee",
        department: { name: "Engineering" },
        position: { name: "Engineer" }
    };
    state.leaveGroups = [
        { status: "PENDING", _count: { _all: 2 } },
        { status: "APPROVED", _count: { _all: 1 } }
    ];
    state.attendanceGroups = [
        { status: "PRESENT", _count: { _all: 17 } },
        { status: "ABSENT", _count: { _all: 1 } }
    ];
    state.goalGroups = [
        { status: "InProgress", _count: { _all: 2 } },
        { status: "Completed", _count: { _all: 3 } }
    ];
    state.evaluationCount = 1;

    const response = await requestAs(
        "/api/v1/dashboard/summary",
        "Employee"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.kind, "personal");
    assert.deepEqual(result.data.employee, {
        employeeId: 12,
        fullName: "Casey Employee",
        department: "Engineering",
        position: "Engineer"
    });
    assert.equal(result.data.leave.pending, 2);
    assert.equal(result.data.attendance.present, 17);
    assert.equal(result.data.performance.activeGoals, 2);
    assert.equal(result.data.performance.completedGoals, 3);
    assert.equal(result.data.performance.evaluations, 1);
    assert.equal(state.authorizationCalls, 1);
});

test("returns only recruitment aggregates to recruiters", async () => {
    state.employeeCount = 24;
    state.vacancyGroups = [{ status: "Open", _count: { _all: 3 } }];
    state.applicationGroups = [{ status: "Submitted", _count: { _all: 8 } }];

    const response = await requestAs("/api/v1/dashboard/summary", "Recruiter");
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.kind, "recruitment");
    assert.equal(result.data.recruitment.vacancies.open, 3);
    assert.equal(result.data.recruitment.applicants.total, 8);
    assert.equal(Object.hasOwn(result.data, "headcount"), false);
});

test("returns zeroes for available dashboard metrics when result sets are empty", async () => {
    const response = await requestAs(
        "/api/v1/dashboard/summary",
        "HR Manager"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.data.headcount.totalEmployees, 0);
    assert.deepEqual(result.data.leave, {
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0
    });
    assert.equal(result.data.recruitment.vacancies.total, 0);
    assert.equal(result.data.recruitment.applicants.total, 0);
    assert.deepEqual(result.data.recruitment.vacancies.byStatus, {});
    assert.deepEqual(result.data.recruitment.applicants.byStatus, {});
});

for (const model of ["employee", "jobVacancy", "jobApplication", "leaveRequest"]) {
    test(`returns an error when the ${model} Prisma query fails`, async () => {
        state.failure = new Error("Database unavailable");
        state.failureModel = model;

        const response = await requestAs(
            "/api/v1/dashboard/summary",
            "HR Manager"
        );
        const result = await response.json();

        assert.equal(response.status, 500);
        assert.equal(result.error.code, "INTERNAL_SERVER_ERROR");
    });
}

test("returns an error when database-backed role authorization fails", async () => {
    state.failure = new Error("Database unavailable");
    state.failureModel = "authorization";

    const response = await requestAs(
        "/api/v1/dashboard/summary",
        "HR Manager"
    );

    assert.equal(response.status, 500);
});

test("protects the reporting endpoint with the same database role authorization", async () => {
    state.employees = [{ employeeId: 3 }, { employeeId: 5 }];

    const response = await requestAs(
        "/api/v1/reports/employees",
        "HR Manager"
    );
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(result.data, {
        total: 2,
        employees: [{ employeeId: 3 }, { employeeId: 5 }],
        pagination: {
            page: 1,
            pageSize: 50,
            totalPages: 1
        }
    });
});

test("keeps login and OTP verification public while logout requires authentication", async () => {
    const login = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
    });
    const otp = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
    });
    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
        method: "POST"
    });

    assert.equal(login.status, 400);
    assert.equal(otp.status, 400);
    assert.equal(logout.status, 401);
});

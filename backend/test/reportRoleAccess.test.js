
const assert = require("node:assert/strict");
const { before, after, beforeEach, test } = require("node:test");
const jwt = require("jsonwebtoken");

const jwtSecret = "report-role-access-test-secret-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);

const state = {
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
        }
    },

    employee: {
        async findMany(query) {
            state.queries.push("employee");
            return [];
        },
        async count() {
            return 0;
        }
    },

    jobVacancy: {
        async findMany(query) {
            state.queries.push("jobVacancy");
            return [];
        },
        async count() {
            return 0;
        },
        async groupBy() {
            return [];
        }
    },

    jobApplication: {
        async findMany(query) {
            state.queries.push("jobApplication");
            return [];
        },
        async count() {
            return 0;
        },
        async groupBy() {
            return [];
        }
    },

    leaveRequest: {
        async findMany(query) {
            state.queries.push("leaveRequest");
            return [];
        },
        async count() {
            return 0;
        },
        async groupBy() {
            return [];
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

const requestAs = async (path, roleName, userId = 501) => {
    const token = createToken(userId, roleName);

    return fetch(`${baseUrl}/api/v1${path}`, {
        headers: {
            authorization: `Bearer ${token}`
        }
    });
};

const allowedAccess = [
    ["/reports/employees", "HR Manager"],
    ["/reports/employees", "System Admin"],

    ["/reports/vacancies", "HR Manager"],
    ["/reports/vacancies", "System Admin"],
    ["/reports/vacancies", "Recruiter"],

    ["/reports/applications", "HR Manager"],
    ["/reports/applications", "System Admin"],
    ["/reports/applications", "Recruiter"],

    ["/reports/leave-requests", "HR Manager"],
    ["/reports/leave-requests", "System Admin"]
];

for (const [path, roleName] of allowedAccess) {
    test(`${roleName} can access ${path}`, async () => {
        const response = await requestAs(path, roleName);

        assert.equal(response.status, 200);
        assert.equal(state.queries.length, 1);
    });
}

const deniedAccess = [
    ["/reports/employees", "Recruiter"],
    ["/reports/employees", "Employee"],
    ["/reports/employees", "Department Manager"],

    ["/reports/vacancies", "Employee"],
    ["/reports/vacancies", "Department Manager"],

    ["/reports/applications", "Employee"],

    ["/reports/leave-requests", "Recruiter"],
    ["/reports/leave-requests", "Employee"]
];

for (const [path, roleName] of deniedAccess) {
    test(`${roleName} cannot access ${path}`, async () => {
        const response = await requestAs(path, roleName);

        assert.equal(response.status, 403);
        assert.equal(state.queries.length, 0);
    });
}

test("blocks unauthenticated access to all reports", async () => {
    const reportPaths = [
        "/reports/employees",
        "/reports/vacancies",
        "/reports/applications",
        "/reports/leave-requests"
    ];

    for (const path of reportPaths) {
        const response = await fetch(`${baseUrl}/api/v1${path}`);

        assert.equal(response.status, 401);
    }

    assert.equal(state.queries.length, 0);
});

test("Employees receive 403 for the attendance report endpoint", async () => {
    const response = await requestAs("/attendance/report", "Employee");

    assert.equal(response.status, 403);
});

test("Employees receive 403 through the legacy employee-report route", async () => {
    const token = createToken(502, "Employee");
    const response = await fetch(`${baseUrl}/api/reports/reports/employees`, {
        headers: { authorization: `Bearer ${token}` }
    });

    assert.equal(response.status, 403);
    assert.equal(state.queries.length, 0);
});

test("Employees receive 403 from employee-management and recruitment data APIs", async () => {
    const token = createToken(503, "Employee");
    const paths = [
        "/api/employees/",
        "/api/departments",
        "/api/positions",
        "/api/v1/reports/vacancies",
        "/api/v1/reports/applications"
    ];

    for (const path of paths) {
        const response = await fetch(`${baseUrl}${path}`, {
            headers: { authorization: `Bearer ${token}` }
        });

        assert.equal(response.status, 403, `${path} should deny Employee access`);
    }

    assert.equal(state.queries.length, 0);
});

test("HR Managers remain authorized for attendance reports, which are still unavailable", async () => {
    const response = await requestAs("/attendance/report", "HR Manager");

    assert.equal(response.status, 503);
});

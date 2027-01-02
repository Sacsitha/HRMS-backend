const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

const jwtSecret = "interview-test-secret-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);
const state = {
    applications: new Map(),
    employees: new Map(),
    interviews: new Map(),
    roles: new Map(),
    sessions: new Map(),
    nextInterviewId: 1
};

function includeInterview(interview) {
    if (!interview) return null;
    const application = state.applications.get(interview.applicationId);
    return {
        ...interview,
        application: application && {
            applicationId: application.applicationId,
            applicationDate: application.applicationDate,
            status: application.status,
            candidate: {
                candidateId: application.candidateId,
                fullName: application.candidate.fullName,
                email: application.candidate.email
            },
            vacancy: {
                vacancyId: application.vacancyId,
                jobTitle: application.vacancy.jobTitle
            }
        },
        interviewer: interview.interviewerEmployeeId === null
            ? null
            : state.employees.get(interview.interviewerEmployeeId)
    };
}

function matchesInterview(interview, where = {}) {
    if (where.interviewStatus && typeof where.interviewStatus === "string" &&
        interview.interviewStatus !== where.interviewStatus) return false;
    if (where.interviewStatus?.not && interview.interviewStatus === where.interviewStatus.not) return false;
    if (where.interviewerEmployeeId !== undefined &&
        interview.interviewerEmployeeId !== where.interviewerEmployeeId) return false;
    if (where.interviewId?.not && interview.interviewId === where.interviewId.not) return false;
    if (where.application?.vacancyId &&
        state.applications.get(interview.applicationId)?.vacancyId !== where.application.vacancyId) return false;
    if (where.interviewDate?.gte && interview.interviewDate < where.interviewDate.gte) return false;
    if (where.interviewDate?.lt && interview.interviewDate >= where.interviewDate.lt) return false;
    return true;
}

const prisma = {
    session: {
        async findUnique({ where }) {
            return state.sessions.get(where.sessionHash) || null;
        }
    },
    userRole: {
        async findFirst({ where }) {
            const roles = state.roles.get(where.userId) || [];
            return roles.some((role) => where.role.roleName.in.includes(role))
                ? { userId: where.userId }
                : null;
        }
    },
    jobApplication: {
        async findUnique({ where }) {
            return state.applications.get(where.applicationId) || null;
        },
        async findMany() {
            return [...state.applications.values()];
        }
    },
    employee: {
        async findMany({ where }) {
            return [...state.employees.values()]
                .filter((employee) => employee.isActive === where.isActive && employee.fullName !== null)
                .sort((left, right) => left.fullName.localeCompare(right.fullName));
        }
    },
    interview: {
        async findMany({ where, skip = 0, take = Number.MAX_SAFE_INTEGER }) {
            return [...state.interviews.values()]
                .filter((interview) => matchesInterview(interview, where))
                .sort((left, right) => left.interviewDate - right.interviewDate)
                .slice(skip, skip + take)
                .map(includeInterview);
        },
        async count({ where }) {
            return [...state.interviews.values()]
                .filter((interview) => matchesInterview(interview, where))
                .length;
        },
        async create({ data }) {
            const interview = { interviewId: state.nextInterviewId++, ...data };
            state.interviews.set(interview.interviewId, interview);
            return includeInterview(interview);
        },
        async findUnique({ where }) {
            return includeInterview(state.interviews.get(where.interviewId));
        },
        async update({ where, data }) {
            const interview = state.interviews.get(where.interviewId);
            if (!interview) {
                const error = new Error("Record not found");
                error.code = "P2025";
                throw error;
            }
            Object.assign(interview, data);
            return includeInterview(interview);
        },
        async updateMany({ where, data }) {
            const interview = state.interviews.get(where.interviewId);
            if (!interview || !matchesInterview(interview, where)) return { count: 0 };
            Object.assign(interview, data);
            return { count: 1 };
        }
    },
    async $transaction(callback) {
        return callback(prisma);
    }
};

require.cache[prismaModulePath].exports = prisma;
delete require.cache[require.resolve("../src/controllers/interviewController")];
delete require.cache[require.resolve("../src/routes/interviewRoutes")];

const interviewRoutes = require("../src/routes/interviewRoutes");
const app = express();
app.use(express.json());
app.use("/api/v1/interviews", interviewRoutes);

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
    if (server) await new Promise((resolve) => server.close(resolve));
    require.cache[prismaModulePath].exports = originalPrisma;
});

beforeEach(() => {
    state.applications.clear();
    state.employees.clear();
    state.interviews.clear();
    state.roles.clear();
    state.sessions.clear();
    state.nextInterviewId = 1;
    state.applications.set(4, {
        applicationId: 4,
        applicationDate: new Date("2026-12-01T00:00:00.000Z"),
        status: "Shortlisted",
        candidateId: 2,
        candidate: { fullName: "Taylor Candidate", email: "taylor@example.test" },
        vacancyId: 9,
        vacancy: { jobTitle: "HR Specialist" }
    });
    state.employees.set(7, {
        employeeId: 7,
        fullName: "Avery Interviewer",
        email: "avery@example.test",
        isActive: true
    });
});

function createToken(userId, roles = ["HR Manager"]) {
    const sessionHash = userId.toString(16).padStart(64, "0");
    state.sessions.set(sessionHash, {
        userId,
        expiresAt: new Date(Date.now() + 60_000)
    });
    state.roles.set(userId, roles);
    return jwt.sign(
        { sub: String(userId), sid: sessionHash },
        jwtSecret,
        { algorithm: "HS256", expiresIn: 60 }
    );
}

function request(path, { method = "GET", token, body } = {}) {
    return fetch(`${baseUrl}/api/v1/interviews${path}`, {
        method,
        headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(body ? { "content-type": "application/json" } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
    });
}

function seedInterview(interviewId, interviewStatus, interviewDate) {
    state.interviews.set(interviewId, {
        interviewId,
        applicationId: 4,
        interviewerEmployeeId: 7,
        interviewDate: new Date(interviewDate),
        interviewType: "Online",
        durationMinutes: 60,
        interviewStatus,
        meetingLocation: "https://meeting.example.test/room"
    });
    state.nextInterviewId = Math.max(state.nextInterviewId, interviewId + 1);
}

test("requires authentication and exactly the recruitment HR roles", async () => {
    assert.equal((await request("/")).status, 401);

    const employeeToken = createToken(1, ["Employee"]);
    assert.equal((await request("/", { token: employeeToken })).status, 403);

    for (const [userId, role] of [[2, "System Admin"], [3, "HR Manager"], [4, "HR Officer"]]) {
        const token = createToken(userId, [role]);
        assert.equal((await request("/", { token })).status, 200);
    }
});

test("lists real interviews with filtered pagination and unfiltered summary counts", async () => {
    seedInterview(1, "Scheduled", "2027-01-10T10:00:00.000Z");
    seedInterview(2, "Completed", "2026-12-10T10:00:00.000Z");
    seedInterview(3, "Cancelled", "2026-12-11T10:00:00.000Z");
    const token = createToken(10);

    const response = await request("/?status=Scheduled&page=1&limit=1", { token });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].application.candidate.fullName, "Taylor Candidate");
    assert.deepEqual(body.summary, { total: 3, upcoming: 1, completed: 1, cancelled: 1 });
    assert.deepEqual(body.pagination, { page: 1, limit: 1, total: 1, totalPages: 1 });
});

test("returns named application and active interviewer options", async () => {
    state.employees.set(8, { employeeId: 8, fullName: null, email: null, isActive: true });
    state.employees.set(9, { employeeId: 9, fullName: "Inactive Person", email: null, isActive: false });
    const token = createToken(11, ["HR Officer"]);

    const response = await request("/options", { token });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.data.applications[0].candidate.fullName, "Taylor Candidate");
    assert.deepEqual(body.data.interviewers.map((employee) => employee.fullName), ["Avery Interviewer"]);
});

test("schedules, completes, and cancels interviews using existing controller operations", async () => {
    const token = createToken(12);
    const scheduled = await request("/", {
        method: "POST",
        token,
        body: {
            applicationId: 4,
            interviewerEmployeeId: 7,
            interviewDate: "2027-01-10T10:00:00.000Z",
            interviewType: "Online",
            meetingLocation: "https://meeting.example.test/new",
            durationMinutes: 60
        }
    });
    const scheduledBody = await scheduled.json();

    assert.equal(scheduled.status, 201);
    assert.equal(scheduledBody.data.meetingLocation, "https://meeting.example.test/new");
    assert.equal(scheduledBody.data.application.candidate.fullName, "Taylor Candidate");

    const completed = await request(`/${scheduledBody.data.interviewId}`, {
        method: "PATCH",
        token,
        body: { interviewStatus: "Completed" }
    });
    assert.equal(completed.status, 200);
    assert.equal((await completed.json()).data.interviewStatus, "Completed");

    const cancelled = await request(`/${scheduledBody.data.interviewId}/cancel`, {
        method: "PATCH",
        token
    });
    assert.equal(cancelled.status, 200);
    assert.equal((await cancelled.json()).data.interviewStatus, "Cancelled");
});

test("validates list paging and interview status updates", async () => {
    const token = createToken(13);
    assert.equal((await request("/?limit=101", { token })).status, 400);

    seedInterview(1, "Scheduled", "2027-01-10T10:00:00.000Z");
    const response = await request("/1", {
        method: "PATCH",
        token,
        body: { interviewStatus: "Unknown" }
    });
    assert.equal(response.status, 400);
});

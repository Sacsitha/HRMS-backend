const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

const jwtSecret = "recruitment-test-secret-at-least-32-bytes";
process.env.JWT_SECRET = jwtSecret;

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);
const state = {
    applications: new Map(),
    candidates: new Map(),
    departments: new Map(),
    nextApplicationId: 1,
    nextCandidateId: 1,
    nextVacancyId: 1,
    positions: new Map(),
    roles: new Map(),
    sessions: new Map(),
    vacancies: new Map(),
    audits: []
};

function includeVacancy(vacancy) {
    if (!vacancy) return null;
    const department = state.departments.get(vacancy.departmentId);
    const position = vacancy.positionId === null ? null : state.positions.get(vacancy.positionId);
    return {
        ...vacancy,
        department: department && { departmentId: department.departmentId, name: department.name },
        position: position && { positionId: position.positionId, name: position.name },
        _count: {
            applications: [...state.applications.values()]
                .filter((application) => application.vacancyId === vacancy.vacancyId).length
        }
    };
}

function includeApplication(application) {
    if (!application) return null;
    return {
        ...application,
        candidate: state.candidates.get(application.candidateId),
        vacancy: includeVacancy(state.vacancies.get(application.vacancyId))
    };
}

const prisma = {
    session: {
        async findUnique({ where }) {
            return state.sessions.get(where.sessionHash) || null;
        }
    },
    userRole: {
        async findFirst({ where }) {
            const roleNames = state.roles.get(where.userId) || [];
            return roleNames.some((role) => where.role.roleName.in.includes(role))
                ? { userId: where.userId }
                : null;
        }
    },
    department: {
        async findUnique({ where }) {
            return state.departments.get(where.departmentId) || null;
        }
    },
    jobPosition: {
        async findUnique({ where }) {
            return state.positions.get(where.positionId) || null;
        }
    },
    jobVacancy: {
        async findMany({ where }) {
            return [...state.vacancies.values()]
                .filter((vacancy) => (!where.status || vacancy.status === where.status)
                    && (!where.departmentId || vacancy.departmentId === where.departmentId))
                .map(includeVacancy);
        },
        async findUnique({ where }) {
            return includeVacancy(state.vacancies.get(where.vacancyId));
        },
        async create({ data }) {
            const vacancy = { vacancyId: state.nextVacancyId++, ...data };
            state.vacancies.set(vacancy.vacancyId, vacancy);
            return includeVacancy(vacancy);
        },
        async update({ where, data }) {
            const vacancy = state.vacancies.get(where.vacancyId);
            if (!vacancy) {
                const error = new Error("Record not found");
                error.code = "P2025";
                throw error;
            }
            Object.assign(vacancy, data);
            return includeVacancy(vacancy);
        },
        async delete({ where }) {
            const vacancy = state.vacancies.get(where.vacancyId);
            if (!vacancy) {
                const error = new Error("Record not found");
                error.code = "P2025";
                throw error;
            }
            state.vacancies.delete(where.vacancyId);
            return vacancy;
        }
    },
    candidate: {
        async findFirst({ where }) {
            const email = where.email.equals.toLowerCase();
            return [...state.candidates.values()].find(
                (candidate) => candidate.email.toLowerCase() === email
            ) || null;
        },
        async create({ data }) {
            const candidate = { candidateId: state.nextCandidateId++, ...data };
            state.candidates.set(candidate.candidateId, candidate);
            return candidate;
        }
    },
    jobApplication: {
        async count({ where }) {
            return [...state.applications.values()]
                .filter((application) => application.vacancyId === where.vacancyId).length;
        },
        async findFirst({ where }) {
            return [...state.applications.values()].find((application) =>
                application.candidateId === where.candidateId
                && application.vacancyId === where.vacancyId) || null;
        },
        async findMany({ where }) {
            return [...state.applications.values()]
                .filter((application) => application.vacancyId === where.vacancyId)
                .map(includeApplication);
        },
        async findUnique({ where }) {
            return includeApplication(state.applications.get(where.applicationId));
        },
        async create({ data }) {
            const application = {
                applicationId: state.nextApplicationId++,
                applicationDate: new Date(),
                status: "Submitted",
                ...data
            };
            state.applications.set(application.applicationId, application);
            return includeApplication(application);
        },
        async update({ where, data }) {
            const application = state.applications.get(where.applicationId);
            if (!application) {
                const error = new Error("Record not found");
                error.code = "P2025";
                throw error;
            }
            Object.assign(application, data);
            return includeApplication(application);
        }
    },
    securityAudit: {
        async create({ data }) {
            state.audits.push(data);
            return data;
        }
    },
    async $transaction(callback) {
        return callback(prisma);
    }
};

require.cache[prismaModulePath].exports = prisma;
delete require.cache[require.resolve("../src/controllers/recruitmentController")];
delete require.cache[require.resolve("../src/routes/recruitmentRoutes")];

const recruitmentRoutes = require("../src/routes/recruitmentRoutes");
const app = express();
app.use(express.json());
app.use("/api/v1/recruitment", recruitmentRoutes);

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
    state.applications.clear();
    state.candidates.clear();
    state.departments = new Map([[1, { departmentId: 1, name: "Engineering" }]]);
    state.positions = new Map([[1, { positionId: 1, departmentId: 1, name: "Engineer" }]]);
    state.nextApplicationId = 1;
    state.nextCandidateId = 1;
    state.nextVacancyId = 1;
    state.roles.clear();
    state.sessions.clear();
    state.vacancies.clear();
    state.audits = [];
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
    return fetch(`${baseUrl}/api/v1/recruitment${path}`, {
        method,
        headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(body ? { "content-type": "application/json" } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {})
    });
}

async function createOpenVacancy(token) {
    const response = await request("/vacancies", {
        method: "POST",
        token,
        body: { jobTitle: "Software Engineer", departmentId: 1, positionId: 1, status: "Open" }
    });
    return { response, body: await response.json() };
}

test("requires authentication and an HR or admin role for recruitment routes", async () => {
    const unauthenticated = await request("/vacancies");
    assert.equal(unauthenticated.status, 401);

    const employeeToken = createToken(10, ["Employee"]);
    const forbidden = await request("/vacancies", { token: employeeToken });
    assert.equal(forbidden.status, 403);

    const recruiterToken = createToken(11, ["Recruiter"]);
    const recruiterDenied = await request("/vacancies", { token: recruiterToken });
    assert.equal(recruiterDenied.status, 403);

    const hrOfficerToken = createToken(12, ["HR Officer"]);
    const allowed = await request("/vacancies", { token: hrOfficerToken });
    assert.equal(allowed.status, 200);
});

test("creates, lists, reads, updates, and deletes a vacancy without applications", async () => {
    const token = createToken(20);
    const { response: createdResponse, body: createdBody } = await createOpenVacancy(token);

    assert.equal(createdResponse.status, 201);
    assert.equal(createdBody.vacancy.jobTitle, "Software Engineer");
    assert.equal(createdBody.vacancy.department.name, "Engineering");
    assert.equal(createdBody.vacancy._count.applications, 0);

    const listResponse = await request("/vacancies?status=Open", { token });
    assert.equal((await listResponse.json()).vacancies.length, 1);

    const id = createdBody.vacancy.vacancyId;
    const getResponse = await request(`/vacancies/${id}`, { token });
    assert.equal((await getResponse.json()).vacancy.vacancyId, id);

    const updateResponse = await request(`/vacancies/${id}`, {
        method: "PATCH",
        token,
        body: { status: "Closed", salaryRange: "LKR 100,000-150,000" }
    });
    const updatedBody = await updateResponse.json();
    assert.equal(updateResponse.status, 200);
    assert.equal(updatedBody.vacancy.status, "Closed");
    assert.equal(updatedBody.vacancy.salaryRange, "LKR 100,000-150,000");

    const deleteResponse = await request(`/vacancies/${id}`, { method: "DELETE", token });
    assert.equal(deleteResponse.status, 204);
    assert.equal(state.vacancies.size, 0);
});

test("validates vacancy fields and department-position membership", async () => {
    const token = createToken(21);
    const invalidStatus = await request("/vacancies", {
        method: "POST",
        token,
        body: { jobTitle: "Engineer", departmentId: 1, status: "Published" }
    });
    assert.equal(invalidStatus.status, 400);

    const missingDepartment = await request("/vacancies", {
        method: "POST",
        token,
        body: { jobTitle: "Engineer", departmentId: 999 }
    });
    assert.equal(missingDepartment.status, 404);

    state.positions.set(2, { positionId: 2, departmentId: 2, name: "Designer" });
    const mismatchedPosition = await request("/vacancies", {
        method: "POST",
        token,
        body: { jobTitle: "Engineer", departmentId: 1, positionId: 2 }
    });
    assert.equal(mismatchedPosition.status, 400);
});

test("adds and lists applicants, rejects duplicates, and updates application status", async () => {
    const token = createToken(22);
    const { body: vacancyBody } = await createOpenVacancy(token);
    const vacancyId = vacancyBody.vacancy.vacancyId;
    const applicant = { fullName: "Alex Candidate", email: "ALEX@example.com", phone: "+15550100100" };

    const createResponse = await request(`/vacancies/${vacancyId}/applications`, {
        method: "POST",
        token,
        body: applicant
    });
    const created = await createResponse.json();
    assert.equal(createResponse.status, 201);
    assert.equal(created.application.candidate.email, "alex@example.com");
    assert.equal(created.application.status, "Submitted");

    const listResponse = await request(`/vacancies/${vacancyId}/applications`, { token });
    assert.equal((await listResponse.json()).applications.length, 1);

    const duplicateResponse = await request(`/vacancies/${vacancyId}/applications`, {
        method: "POST",
        token,
        body: applicant
    });
    assert.equal(duplicateResponse.status, 409);

    const statusResponse = await request(
        `/applications/${created.application.applicationId}/status`,
        { method: "PATCH", token, body: { status: "Shortlisted" } }
    );
    const statusBody = await statusResponse.json();
    assert.equal(statusResponse.status, 200);
    assert.equal(statusBody.application.status, "Shortlisted");

    const invalidStatus = await request(
        `/applications/${created.application.applicationId}/status`,
        { method: "PATCH", token, body: { status: "Hired" } }
    );
    assert.equal(invalidStatus.status, 400);
});

test("does not delete vacancies with applications or add applicants to closed vacancies", async () => {
    const token = createToken(23);
    const { body: vacancyBody } = await createOpenVacancy(token);
    const vacancyId = vacancyBody.vacancy.vacancyId;
    const applicationResponse = await request(`/vacancies/${vacancyId}/applications`, {
        method: "POST",
        token,
        body: { fullName: "Alex Candidate", email: "alex@example.com" }
    });
    assert.equal(applicationResponse.status, 201);

    const deleteResponse = await request(`/vacancies/${vacancyId}`, { method: "DELETE", token });
    assert.equal(deleteResponse.status, 409);
    assert.equal(state.vacancies.size, 1);

    await request(`/vacancies/${vacancyId}`, {
        method: "PATCH",
        token,
        body: { status: "Closed" }
    });
    const closedApplicationResponse = await request(`/vacancies/${vacancyId}/applications`, {
        method: "POST",
        token,
        body: { fullName: "Another Candidate", email: "another@example.com" }
    });
    assert.equal(closedApplicationResponse.status, 409);
});

const assert = require("node:assert/strict");
const express = require("express");
const test = require("node:test");

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
    test("database-backed recruitment integration requires TEST_DATABASE_URL", { skip: true }, () => {});
} else {
    const databaseUrl = new URL(testDatabaseUrl);
    const databaseName = decodeURIComponent(databaseUrl.pathname.replace(/^\/+/, ""));
    if (!/(^|[_-])test([_-]|$)/i.test(databaseName)) {
        throw new Error("TEST_DATABASE_URL must point to a database with 'test' in its name");
    }
    if (process.env.CONFIRM_RECRUITMENT_TEST_DATABASE !== databaseName) {
        throw new Error(
            "Set CONFIRM_RECRUITMENT_TEST_DATABASE to the exact database name in TEST_DATABASE_URL"
        );
    }

    process.env.DATABASE_URL = testDatabaseUrl;

    const prisma = require("../src/config/prisma");
    const vacancyRoutes = require("../src/routes/vacancyRoutes");
    const applicationRoutes = require("../src/routes/applicationRoutes");
    const interviewRoutes = require("../src/routes/interviewRoutes");

    function createApiApp() {
        const app = express();
        app.use(express.json({ limit: "32kb" }));
        app.use((req, res, next) => {
            req.user = { roles: ["HR Manager"] };
            next();
        });
        app.use("/api/v1/job-vacancies", vacancyRoutes);
        app.use("/api/v1/job-applications", applicationRoutes);
        app.use("/api/v1/interviews", interviewRoutes);
        return app;
    }

    async function request(baseUrl, path, { method = "GET", body } = {}) {
        const response = await fetch(`${baseUrl}${path}`, {
            method,
            headers: body === undefined ? {} : { "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body)
        });
        return {
            response,
            body: response.status === 204 ? null : await response.json()
        };
    }

    test("recruitment APIs persist and enforce BE-18, BE-19, and BE-20 rules in the isolated test database", async () => {
        await prisma.$connect();

        let departmentId;
        let employeeId;
        let vacancyId;
        let candidateId;
        let applicationId;
        const interviewIds = [];
        const email = `recruitment-${Date.now()}-${Math.random().toString(16).slice(2)}@example.test`;
        let server;

        try {
            const department = await prisma.department.create({ data: {} });
            departmentId = department.departmentId;
            const employee = await prisma.employee.create({ data: {} });
            employeeId = employee.employeeId;

            const app = createApiApp();
            server = app.listen(0, "127.0.0.1");
            await new Promise((resolve) => server.once("listening", resolve));
            const baseUrl = `http://127.0.0.1:${server.address().port}`;

            const created = await request(baseUrl, "/api/v1/job-vacancies", {
                method: "POST",
                body: {
                    departmentId,
                    jobTitle: "Integration Test Engineer",
                    jobDescription: "Temporary test record"
                }
            });
            assert.equal(created.response.status, 201);
            vacancyId = created.body.data.vacancyId;
            assert.equal(created.body.data.status, "Draft");

            const publicDraft = await request(baseUrl, `/api/v1/job-vacancies/${vacancyId}`);
            assert.equal(publicDraft.response.status, 404);

            const published = await request(baseUrl, `/api/v1/job-vacancies/${vacancyId}/publish`, {
                method: "POST"
            });
            assert.equal(published.response.status, 200);
            assert.equal(published.body.data.status, "Open");

            const publicList = await request(baseUrl, "/api/v1/job-vacancies");
            assert.equal(publicList.response.status, 200);
            assert.ok(publicList.body.data.some((vacancy) => vacancy.vacancyId === vacancyId));

            const applicationSubmission = await request(baseUrl, "/api/v1/job-applications", {
                method: "POST",
                body: {
                    fullName: "Integration Candidate",
                    email,
                    phone: "+1 555 123 4567",
                    vacancyId
                }
            });
            assert.equal(applicationSubmission.response.status, 202);
            const candidate = await prisma.candidate.findFirst({ where: { email } });
            candidateId = candidate.candidateId;
            const application = await prisma.jobApplication.findFirst({
                where: { candidateId, vacancyId }
            });
            applicationId = application.applicationId;

            const duplicate = await request(baseUrl, "/api/v1/job-applications", {
                method: "POST",
                body: {
                    fullName: "Integration Candidate",
                    email,
                    vacancyId
                }
            });
            assert.equal(duplicate.response.status, 202);
            assert.equal(await prisma.jobApplication.count({ where: { candidateId, vacancyId } }), 1);

            const listedApplications = await request(baseUrl, "/api/v1/job-applications");
            assert.equal(listedApplications.response.status, 200);
            assert.ok(listedApplications.body.data.some((item) => item.applicationId === applicationId));
            assert.ok(listedApplications.body.data.some((item) => item.candidate.email === email));

            const screeningTransition = await request(baseUrl, `/api/v1/job-applications/${applicationId}/status`, {
                method: "PATCH",
                body: { status: "Screening" }
            });
            assert.equal(screeningTransition.response.status, 200);
            assert.equal(screeningTransition.body.data.status, "Screening");
            const shortlistTransition = await request(baseUrl, `/api/v1/job-applications/${applicationId}/status`, {
                method: "PATCH",
                body: { status: "Shortlisted" }
            });
            assert.equal(shortlistTransition.response.status, 200);
            assert.equal(shortlistTransition.body.data.status, "Shortlisted");
            const invalidTransition = await request(baseUrl, `/api/v1/job-applications/${applicationId}/status`, {
                method: "PATCH",
                body: { status: "Submitted" }
            });
            assert.equal(invalidTransition.response.status, 409);

            const firstInterviewDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
            const firstInterview = await request(baseUrl, "/api/v1/interviews", {
                method: "POST",
                body: {
                    applicationId,
                    interviewerEmployeeId: employeeId,
                    interviewDate: firstInterviewDate.toISOString(),
                    interviewType: "Video",
                    durationMinutes: 45
                }
            });
            assert.equal(firstInterview.response.status, 201);
            interviewIds.push(firstInterview.body.data.interviewId);
            assert.equal(
                (await prisma.jobApplication.findUnique({ where: { applicationId } })).status,
                "Interview"
            );

            const rejectWhileScheduled = await request(
                baseUrl,
                `/api/v1/job-applications/${applicationId}/status`,
                { method: "PATCH", body: { status: "Rejected" } }
            );
            assert.equal(rejectWhileScheduled.response.status, 409);
            assert.equal(rejectWhileScheduled.body.error.code, "SCHEDULED_INTERVIEW_EXISTS");

            const conflict = await request(baseUrl, "/api/v1/interviews", {
                method: "POST",
                body: {
                    applicationId,
                    interviewerEmployeeId: employeeId,
                    interviewDate: new Date(firstInterviewDate.getTime() + 15 * 60 * 1000).toISOString(),
                    interviewType: "Video",
                    durationMinutes: 30
                }
            });
            assert.equal(conflict.response.status, 409);

            const interviewList = await request(baseUrl, "/api/v1/interviews");
            assert.equal(interviewList.response.status, 200);
            assert.ok(interviewList.body.data.some((item) => item.interviewId === interviewIds[0]));

            const cancelled = await request(
                baseUrl,
                `/api/v1/interviews/${interviewIds[0]}/cancel`,
                { method: "PATCH" }
            );
            assert.equal(cancelled.response.status, 200);
            assert.equal(cancelled.body.data.interviewStatus, "Cancelled");

            const rejectAfterCancel = await request(
                baseUrl,
                `/api/v1/job-applications/${applicationId}/status`,
                { method: "PATCH", body: { status: "Rejected" } }
            );
            assert.equal(rejectAfterCancel.response.status, 200);

            const scheduleRejectedApplication = await request(baseUrl, "/api/v1/interviews", {
                method: "POST",
                body: {
                    applicationId,
                    interviewerEmployeeId: employeeId,
                    interviewDate: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
                    interviewType: "Video",
                    durationMinutes: 45
                }
            });
            assert.equal(scheduleRejectedApplication.response.status, 409);
            assert.equal(scheduleRejectedApplication.body.error.code, "APPLICATION_REJECTED");

            const deleteVacancy = await request(baseUrl, `/api/v1/job-vacancies/${vacancyId}`, {
                method: "DELETE"
            });
            assert.equal(deleteVacancy.response.status, 409);
        } finally {
            if (server) {
                server.closeAllConnections();
                await new Promise((resolve) => server.close(resolve));
            }
            if (interviewIds.length) {
                await prisma.interview.deleteMany({
                    where: { interviewId: { in: interviewIds } }
                });
            }
            const testCandidates = await prisma.candidate.findMany({
                where: { email },
                select: { candidateId: true }
            });
            const testCandidateIds = testCandidates.map((candidate) => candidate.candidateId);
            const applicationFilters = [];
            if (testCandidateIds.length) {
                applicationFilters.push({ candidateId: { in: testCandidateIds } });
            }
            if (vacancyId) {
                applicationFilters.push({ vacancyId });
            }
            if (applicationId) {
                applicationFilters.push({ applicationId });
            }

            const testApplications = applicationFilters.length
                ? await prisma.jobApplication.findMany({
                    where: { OR: applicationFilters },
                    select: { applicationId: true }
                })
                : [];
            const testApplicationIds = testApplications.map((application) => application.applicationId);
            if (testApplicationIds.length) {
                await prisma.interview.deleteMany({
                    where: { applicationId: { in: testApplicationIds } }
                });
                await prisma.jobApplication.deleteMany({
                    where: { applicationId: { in: testApplicationIds } }
                });
            }
            if (testCandidateIds.length) {
                await prisma.candidate.deleteMany({
                    where: { candidateId: { in: testCandidateIds } }
                });
            }
            if (vacancyId) {
                await prisma.jobVacancy.deleteMany({ where: { vacancyId } });
            }
            if (employeeId) {
                await prisma.employee.deleteMany({ where: { employeeId } });
            }
            if (departmentId) {
                await prisma.department.deleteMany({ where: { departmentId } });
            }
            await prisma.$disconnect();
        }
    });
}

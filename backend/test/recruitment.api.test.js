const assert = require("node:assert/strict");
const express = require("express");
const test = require("node:test");
const prisma = require("../src/config/prisma");
const vacancyRoutes = require("../src/routes/vacancyRoutes");
const applicationRoutes = require("../src/routes/applicationRoutes");
const interviewRoutes = require("../src/routes/interviewRoutes");
const { createRateLimiter } = require("../src/middleware/recruitmentRateLimit");

test.describe("Recruitment API", { concurrency: false }, () => {
const restorers = [];
let testAppId = 0;

function stub(target, name, implementation) {
    const original = target[name];
    target[name] = implementation;
    restorers.push(() => {
        target[name] = original;
    });
}

function stubTransaction(transaction) {
    stub(prisma, "$transaction", (operation) => {
        if (typeof operation === "function") {
            return operation(transaction, { isolationLevel: "Serializable" });
        }
        return Promise.all(operation);
    });
}

function createApiApp(roles) {
    const app = express();
    const appId = ++testAppId;
    app.use(express.json({ limit: "32kb" }));
    app.use((req, res, next) => {
        req.socket = { remoteAddress: `recruitment-test-${appId}` };
        next();
    });
    if (roles) {
        app.use((req, res, next) => {
            req.user = { roles };
            next();
        });
    }
    app.use("/api/v1/job-vacancies", vacancyRoutes);
    app.use("/api/v1/job-applications", applicationRoutes);
    app.use("/api/v1/interviews", interviewRoutes);
    return app;
}

async function withApi(roles, callback) {
    const server = createApiApp(roles).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
        return await callback(baseUrl);
    } finally {
        server.closeAllConnections();
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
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

test.afterEach(() => {
    while (restorers.length) {
        restorers.pop()();
    }
});

test("application status updates allow the next valid workflow transition", async () => {
    let status = "Submitted";
    stubTransaction({
        jobApplication: {
            findUnique: async () => ({ applicationId: 5, status }),
            updateMany: async ({ data }) => {
                status = data.status;
                return { count: 1 };
            }
        }
    });

    await withApi(["Recruiter"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-applications/5/status", {
            method: "PATCH",
            body: { status: "Screening" }
        });
        assert.equal(result.response.status, 200);
        assert.equal(result.body.data.status, "Screening");
    });
});

test("private recruitment routes fail closed without an authenticated principal", async () => {
    await withApi(null, async (baseUrl) => {
        const routes = [
            ["POST", "/api/v1/job-vacancies", { departmentId: 1, jobTitle: "Engineer" }],
            ["GET", "/api/v1/job-applications", undefined],
            ["GET", "/api/v1/interviews", undefined]
        ];

        for (const [method, path, body] of routes) {
            const result = await request(baseUrl, path, { method, body });
            assert.equal(result.response.status, 401);
            assert.equal(result.body.error.code, "AUTHENTICATION_REQUIRED");
        }
    });
});

test("candidate submission retries a serialization conflict without duplicating an application", async () => {
    let attempts = 0;
    const transaction = {
        jobVacancy: {
            findUnique: async () => ({ vacancyId: 2, status: "Open" })
        },
        candidate: {
            findMany: async () => [{ candidateId: 4 }]
        },
        jobApplication: {
            findFirst: async () => ({ applicationId: 5 }),
            create: async () => {
                throw new Error("Retry should find the existing application");
            }
        }
    };
    stub(prisma, "$transaction", async (operation, options) => {
        attempts += 1;
        if (attempts === 1) {
            const error = new Error("serialization failure");
            error.code = "P2034";
            throw error;
        }
        return operation(transaction, options);
    });

    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-applications", {
            method: "POST",
            body: {
                fullName: "Candidate",
                email: "candidate@example.com",
                vacancyId: 2
            }
        });
        assert.equal(result.response.status, 201);
        assert.equal(attempts, 2);
    });
});

test("concurrent duplicate submissions commit one application and keep the original creation status", async () => {
    let committedCandidate = null;
    let committedApplication = null;
    let candidateIdSequence = 0;
    let committedApplications = 0;
    let initialReads = 0;
    let releaseInitialReads;
    const initialReadBarrier = new Promise((resolve) => {
        releaseInitialReads = resolve;
    });

    stub(prisma, "$transaction", async (operation) => {
        const snapshotCandidate = committedCandidate;
        const snapshotApplication = committedApplication;
        const staged = { candidate: null, application: null };
        const transaction = {
            jobVacancy: {
                findUnique: async () => ({ vacancyId: 2, status: "Open" })
            },
            candidate: {
                findMany: async () => {
                    if (snapshotCandidate) {
                        return [snapshotCandidate];
                    }
                    initialReads += 1;
                    if (initialReads === 2) {
                        releaseInitialReads();
                    }
                    await initialReadBarrier;
                    return [];
                },
                create: async () => {
                    staged.candidate = { candidateId: ++candidateIdSequence };
                    return staged.candidate;
                }
            },
            jobApplication: {
                findFirst: async () => snapshotApplication,
                create: async () => {
                    staged.application = { applicationId: candidateIdSequence };
                    return staged.application;
                }
            }
        };
        const result = await operation(transaction, { isolationLevel: "Serializable" });
        if (staged.application) {
            if (committedApplication) {
                const error = new Error("serialization failure");
                error.code = "P2034";
                throw error;
            }
            committedCandidate = staged.candidate;
            committedApplication = staged.application;
            committedApplications += 1;
        }
        return result;
    });

    await withApi(null, async (baseUrl) => {
        const submissions = await Promise.all([
            request(baseUrl, "/api/v1/job-applications", {
                method: "POST",
                body: {
                    fullName: "Concurrent Candidate",
                    email: "concurrent@example.com",
                    vacancyId: 2
                }
            }),
            request(baseUrl, "/api/v1/job-applications", {
                method: "POST",
                body: {
                    fullName: "Concurrent Candidate",
                    email: "CONCURRENT@example.com",
                    vacancyId: 2
                }
            })
        ]);
        assert.deepEqual(submissions.map((item) => item.response.status), [201, 201]);
        assert.deepEqual(submissions.map((item) => item.body), [
            { success: true, message: "Application received" },
            { success: true, message: "Application received" }
        ]);
        assert.equal(committedApplications, 1);
    });
});

test("client-supplied role fields do not authorize a protected route", async () => {
    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-vacancies", {
            method: "POST",
            body: { role: "HR Manager", departmentId: 1, jobTitle: "Engineer" }
        });
        assert.equal(result.response.status, 401);
        assert.equal(result.body.error.code, "AUTHENTICATION_REQUIRED");
    });
});

test("non-recruitment roles are forbidden from protected routes", async () => {
    await withApi(["Employee"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-vacancies", {
            method: "POST",
            body: { departmentId: 1, jobTitle: "Engineer" }
        });
        assert.equal(result.response.status, 403);
        assert.equal(result.body.error.code, "FORBIDDEN");
    });
});

test("public vacancy listing is paginated and only selects open vacancies", async () => {
    const vacancies = [{ vacancyId: 1, jobTitle: "Engineer", status: "Open" }];
    stub(prisma.jobVacancy, "findMany", async (args) => {
        assert.deepEqual(args.where, { status: "Open" });
        assert.equal(args.take, 50);
        return vacancies;
    });
    stub(prisma.jobVacancy, "count", async (args) => {
        assert.deepEqual(args.where, { status: "Open" });
        return 1;
    });
    stub(prisma, "$transaction", (operations) => Promise.all(operations));

    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-vacancies");
        assert.equal(result.response.status, 200);
        assert.deepEqual(result.body.data, vacancies);
        assert.deepEqual(result.body.pagination, { page: 1, pageSize: 50, total: 1 });
    });
});

test("public vacancy detail hides draft and closed vacancies", async () => {
    stub(prisma.jobVacancy, "findUnique", async () => ({
        vacancyId: 8,
        jobTitle: "Private role",
        status: "Draft"
    }));

    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-vacancies/8");
        assert.equal(result.response.status, 404);
        assert.equal(result.body.error.code, "NOT_FOUND");
    });
});

test("public vacancy pagination rejects invalid limits", async () => {
    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-vacancies?pageSize=101");
        assert.equal(result.response.status, 400);
        assert.equal(result.body.error.code, "VALIDATION_ERROR");
    });
});

test("candidate submission validates fields before database access", async () => {
    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-applications", {
            method: "POST",
            body: { fullName: "Candidate", email: "bad-email", vacancyId: 1 }
        });
        assert.equal(result.response.status, 400);
        assert.equal(result.body.error.code, "VALIDATION_ERROR");
    });
});

test("public application submission returns no candidate PII or application identifier", async () => {
    const transaction = {
        jobVacancy: {
            findUnique: async () => ({ vacancyId: 2, status: "Open" })
        },
        candidate: {
            findMany: async () => [],
            create: async ({ data }) => {
                assert.equal(data.email, "candidate@example.com");
                return { candidateId: 4 };
            }
        },
        jobApplication: {
            findFirst: async () => null,
            create: async ({ data }) => {
                assert.deepEqual(data, {
                    candidateId: 4,
                    vacancyId: 2,
                    resumePath: null
                });
                return { applicationId: 7 };
            }
        }
    };
    stubTransaction(transaction);

    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-applications", {
            method: "POST",
            body: {
                fullName: "Candidate Name",
                email: " Candidate@Example.com ",
                phone: "+1 555 123 4567",
                vacancyId: 2
            }
        });
        assert.equal(result.response.status, 201);
        assert.deepEqual(result.body, { success: true, message: "Application received" });
        assert.equal(JSON.stringify(result.body).includes("candidate@example.com"), false);
        assert.equal(Object.hasOwn(result.body, "applicationId"), false);
    });
});

test("duplicate candidate application creates no second application and returns the same public response", async () => {
    let creates = 0;
    const transaction = {
        jobVacancy: {
            findUnique: async () => ({ vacancyId: 2, status: "Open" })
        },
        candidate: {
            findMany: async () => [{ candidateId: 4 }],
            create: async () => {
                throw new Error("Existing candidates must not be recreated");
            }
        },
        jobApplication: {
            findFirst: async () => ({ applicationId: 5 }),
            create: async () => {
                creates += 1;
            }
        }
    };
    stubTransaction(transaction);

    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-applications", {
            method: "POST",
            body: {
                fullName: "Candidate Name",
                email: "candidate@example.com",
                vacancyId: 2
            }
        });
        assert.equal(result.response.status, 201);
        assert.deepEqual(result.body, { success: true, message: "Application received" });
        assert.equal(creates, 0);
    });
});

test("closed vacancies do not accept public applications", async () => {
    stubTransaction({
        jobVacancy: {
            findUnique: async () => ({ vacancyId: 2, status: "Closed" })
        }
    });

    await withApi(null, async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-applications", {
            method: "POST",
            body: { fullName: "Candidate", email: "candidate@example.com", vacancyId: 2 }
        });
        assert.equal(result.response.status, 404);
        assert.equal(result.body.error.code, "VACANCY_NOT_FOUND");
    });
});

test("recruiters can create vacancies through the role-protected route", async () => {
    const expected = { vacancyId: 3, departmentId: 1, jobTitle: "Engineer", status: "Draft" };
    stub(prisma.department, "findUnique", async () => ({ departmentId: 1 }));
    stub(prisma.jobVacancy, "create", async ({ data }) => {
        assert.equal(data.jobTitle, "Engineer");
        return expected;
    });

    await withApi(["Recruiter"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-vacancies", {
            method: "POST",
            body: { departmentId: 1, jobTitle: " Engineer " }
        });
        assert.equal(result.response.status, 201);
        assert.deepEqual(result.body.data, expected);
    });
});

test("vacancy updates, publishing, and closing enforce the vacancy state machine", async () => {
    let vacancy = { vacancyId: 3, status: "Draft", publishedAt: null, jobTitle: "Engineer" };
    stubTransaction({
        jobVacancy: {
            findUnique: async () => ({ ...vacancy }),
            update: async ({ data }) => {
                vacancy = { ...vacancy, ...data };
                return { ...vacancy };
            }
        }
    });

    await withApi(["HR Manager"], async (baseUrl) => {
        const updated = await request(baseUrl, "/api/v1/job-vacancies/3", {
            method: "PATCH",
            body: { jobTitle: "Senior Engineer" }
        });
        assert.equal(updated.response.status, 200);
        assert.equal(updated.body.data.jobTitle, "Senior Engineer");

        const published = await request(baseUrl, "/api/v1/job-vacancies/3/publish", {
            method: "POST"
        });
        assert.equal(published.response.status, 200);
        assert.equal(published.body.data.status, "Open");
        assert.ok(published.body.data.publishedAt);

        const closed = await request(baseUrl, "/api/v1/job-vacancies/3/close", {
            method: "POST"
        });
        assert.equal(closed.response.status, 200);
        assert.equal(closed.body.data.status, "Closed");

        const reopened = await request(baseUrl, "/api/v1/job-vacancies/3/publish", {
            method: "POST"
        });
        assert.equal(reopened.response.status, 409);
        assert.equal(reopened.body.error.code, "INVALID_STATUS_TRANSITION");
    });
});

test("vacancy updates return 404 before validating references for a missing vacancy", async () => {
    stubTransaction({
        jobVacancy: {
            findUnique: async () => null
        }
    });

    await withApi(["HR Officer"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-vacancies/999", {
            method: "PATCH",
            body: { departmentId: 1000 }
        });
        assert.equal(result.response.status, 404);
        assert.equal(result.body.error.code, "NOT_FOUND");
    });
});

test("application status updates reject terminal status transitions", async () => {
    let updates = 0;
    stubTransaction({
        jobApplication: {
            findUnique: async () => ({ status: "Selected" }),
            updateMany: async () => {
                updates += 1;
                return { count: 1 };
            }
        }
    });

    await withApi(["HR Manager"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-applications/5/status", {
            method: "PATCH",
            body: { status: "Rejected" }
        });
        assert.equal(result.response.status, 409);
        assert.equal(result.body.error.code, "INVALID_STATUS_TRANSITION");
        assert.equal(updates, 0);
    });
});

test("terminal application status updates are blocked while an interview is scheduled", async () => {
    let updated = false;
    stubTransaction({
        jobApplication: {
            findUnique: async () => ({ status: "Interview" }),
            updateMany: async () => {
                updated = true;
                return { count: 1 };
            }
        },
        interview: {
            count: async (args) => {
                assert.deepEqual(args.where, {
                    applicationId: 5,
                    interviewStatus: "Scheduled"
                });
                return 1;
            }
        }
    });

    await withApi(["HR Manager"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-applications/5/status", {
            method: "PATCH",
            body: { status: "Rejected" }
        });
        assert.equal(result.response.status, 409);
        assert.equal(result.body.error.code, "SCHEDULED_INTERVIEW_EXISTS");
        assert.equal(updated, false);
    });
});

test("application status updates reject malformed and missing records", async () => {
    await withApi(["HR Officer"], async (baseUrl) => {
        const invalid = await request(baseUrl, "/api/v1/job-applications/5/status", {
            method: "PATCH",
            body: { status: "Unknown" }
        });
        assert.equal(invalid.response.status, 400);
        assert.equal(invalid.body.error.code, "VALIDATION_ERROR");

        stubTransaction({
            jobApplication: {
                findUnique: async () => null
            }
        });
        const missing = await request(baseUrl, "/api/v1/job-applications/999/status", {
            method: "PATCH",
            body: { status: "Screening" }
        });
        assert.equal(missing.response.status, 404);
        assert.equal(missing.body.error.code, "NOT_FOUND");
    });
});

test("interview scheduling rejects invalid or past dates before database access", async () => {
    await withApi(["Recruiter"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/interviews", {
            method: "POST",
            body: {
                applicationId: 1,
                interviewDate: "2020-02-31T12:00:00Z",
                interviewType: "Video"
            }
        });
        assert.equal(result.response.status, 400);
        assert.equal(result.body.error.code, "VALIDATION_ERROR");
    });
});

test("interview scheduling detects overlapping assignments", async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const transaction = {
        jobApplication: {
            findUnique: async () => ({ applicationId: 1, status: "Shortlisted" }),
            updateMany: async () => ({ count: 1 })
        },
        employee: {
            findUnique: async () => ({ employeeId: 9 })
        },
        interview: {
            findMany: async () => [{
                interviewDate: new Date(future.getTime() - 15 * 60 * 1000),
                durationMinutes: 60
            }],
            create: async () => {
                throw new Error("Conflicting interviews must not be created");
            }
        }
    };
    stubTransaction(transaction);

    await withApi(["Recruiter"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/interviews", {
            method: "POST",
            body: {
                applicationId: 1,
                interviewerEmployeeId: 9,
                interviewDate: future.toISOString(),
                interviewType: "Video",
                durationMinutes: 30
            }
        });
        assert.equal(result.response.status, 409);
        assert.equal(result.body.error.code, "INTERVIEW_CONFLICT");
    });
});

test("rejected and non-shortlisted applications cannot be scheduled for interviews", async () => {
    for (const [status, errorCode] of [
        ["Rejected", "APPLICATION_REJECTED"],
        ["Screening", "APPLICATION_NOT_READY"]
    ]) {
        let creates = 0;
        stubTransaction({
            jobApplication: {
                findUnique: async () => ({ applicationId: 1, status }),
                updateMany: async () => ({ count: 1 })
            },
            interview: {
                create: async () => {
                    creates += 1;
                }
            }
        });

        await withApi(["Recruiter"], async (baseUrl) => {
            const result = await request(baseUrl, "/api/v1/interviews", {
                method: "POST",
                body: {
                    applicationId: 1,
                    interviewDate: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
                    interviewType: "Video"
                }
            });
            assert.equal(result.response.status, 409);
            assert.equal(result.body.error.code, errorCode);
            assert.equal(creates, 0);
        });
        while (restorers.length) {
            restorers.pop()();
        }
    }
});

test("scheduling a shortlisted application changes its status in the same transaction", async () => {
    let applicationStatus = "Shortlisted";
    const transaction = {
        jobApplication: {
            findUnique: async () => ({ applicationId: 1, status: applicationStatus }),
            updateMany: async ({ where, data }) => {
                assert.equal(where.status, "Shortlisted");
                applicationStatus = data.status;
                return { count: 1 };
            }
        },
        interview: {
            findMany: async () => [],
            create: async () => {
                assert.equal(applicationStatus, "Interview");
                return {
                    interviewId: 10,
                    interviewStatus: "Scheduled",
                    application: { status: applicationStatus }
                };
            }
        }
    };
    stubTransaction(transaction);

    await withApi(["Recruiter"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/interviews", {
            method: "POST",
            body: {
                applicationId: 1,
                interviewDate: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
                interviewType: "Video"
            }
        });
        assert.equal(result.response.status, 201);
        assert.equal(applicationStatus, "Interview");
    });
});

test("concurrent interview schedules for one interviewer preserve a single time slot", async () => {
    let committedSchedule = false;
    let committedApplicationStatus = "Shortlisted";
    let scheduleCreates = 0;
    let conflictReads = 0;
    let releaseConflictReads;
    const conflictReadBarrier = new Promise((resolve) => {
        releaseConflictReads = resolve;
    });

    stub(prisma, "$transaction", async (operation) => {
        const snapshotSchedule = committedSchedule;
        const snapshotStatus = committedApplicationStatus;
        const staged = { schedule: false, applicationStatus: snapshotStatus };
        const transaction = {
            jobApplication: {
                findUnique: async () => ({ applicationId: 1, status: snapshotStatus }),
                updateMany: async () => {
                    staged.applicationStatus = "Interview";
                    return { count: 1 };
                }
            },
            employee: {
                findUnique: async () => ({ employeeId: 7 })
            },
            interview: {
                findMany: async () => {
                    conflictReads += 1;
                    if (conflictReads === 2) {
                        releaseConflictReads();
                    }
                    await conflictReadBarrier;
                    return snapshotSchedule ? [{
                        interviewDate: new Date(Date.now() + 60 * 60 * 1000),
                        durationMinutes: 60
                    }] : [];
                },
                create: async () => {
                    staged.schedule = true;
                    return { interviewId: ++scheduleCreates, interviewStatus: "Scheduled" };
                }
            }
        };
        const result = await operation(transaction, { isolationLevel: "Serializable" });
        if (staged.schedule) {
            if (committedSchedule) {
                const error = new Error("serialization failure");
                error.code = "P2034";
                throw error;
            }
            committedSchedule = true;
            committedApplicationStatus = staged.applicationStatus;
        }
        return result;
    });

    await withApi(["Recruiter"], async (baseUrl) => {
        const interviewDate = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        const results = await Promise.all([
            request(baseUrl, "/api/v1/interviews", {
                method: "POST",
                body: { applicationId: 1, interviewerEmployeeId: 7, interviewDate, interviewType: "Video" }
            }),
            request(baseUrl, "/api/v1/interviews", {
                method: "POST",
                body: { applicationId: 2, interviewerEmployeeId: 7, interviewDate, interviewType: "Video" }
            })
        ]);
        assert.deepEqual(results.map((result) => result.response.status).sort(), [201, 409]);
        assert.equal(committedSchedule, true);
        assert.equal(committedApplicationStatus, "Interview");
    });
});

test("rescheduling validates the new interviewer employee reference", async () => {
    stubTransaction({
        interview: {
            findUnique: async () => ({
                interviewId: 10,
                interviewStatus: "Scheduled",
                interviewDate: new Date(Date.now() + 60 * 60 * 1000),
                durationMinutes: 45,
                interviewerEmployeeId: 9
            })
        },
        employee: {
            findUnique: async () => null
        }
    });

    await withApi(["Recruiter"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/interviews/10", {
            method: "PATCH",
            body: { interviewerEmployeeId: 999 }
        });
        assert.equal(result.response.status, 404);
        assert.equal(result.body.error.code, "INTERVIEWER_NOT_FOUND");
    });
});

test("interview scheduling, rescheduling, and cancellation persist valid state transitions", async () => {
    let currentInterview = null;
    const transaction = {
        jobApplication: {
            findUnique: async () => ({ applicationId: 1, status: "Shortlisted" }),
            updateMany: async () => ({ count: 1 })
        },
        employee: {
            findUnique: async () => ({ employeeId: 9 })
        },
        interview: {
            findMany: async () => [],
            create: async ({ data }) => {
                currentInterview = { interviewStatus: "Scheduled", ...data, interviewId: 10 };
                return currentInterview;
            },
            findUnique: async () => currentInterview,
            update: async ({ data }) => {
                currentInterview = { ...currentInterview, ...data };
                return currentInterview;
            },
            updateMany: async ({ where, data }) => {
                if (currentInterview.interviewStatus !== where.interviewStatus) {
                    return { count: 0 };
                }
                currentInterview = { ...currentInterview, ...data };
                return { count: 1 };
            }
        }
    };
    stubTransaction(transaction);

    await withApi(["Recruiter"], async (baseUrl) => {
        const firstDate = new Date(Date.now() + 60 * 60 * 1000);
        const scheduled = await request(baseUrl, "/api/v1/interviews", {
            method: "POST",
            body: {
                applicationId: 1,
                interviewerEmployeeId: 9,
                interviewDate: firstDate.toISOString(),
                interviewType: "Video",
                durationMinutes: 45
            }
        });
        assert.equal(scheduled.response.status, 201);
        assert.equal(scheduled.body.data.interviewStatus, "Scheduled");

        const rescheduled = await request(baseUrl, "/api/v1/interviews/10", {
            method: "PATCH",
            body: {
                interviewDate: new Date(firstDate.getTime() + 24 * 60 * 60 * 1000).toISOString(),
                durationMinutes: 60
            }
        });
        assert.equal(rescheduled.response.status, 200);
        assert.equal(rescheduled.body.data.durationMinutes, 60);

        const cancelled = await request(baseUrl, "/api/v1/interviews/10/cancel", { method: "PATCH" });
        assert.equal(cancelled.response.status, 200);
        assert.equal(cancelled.body.data.interviewStatus, "Cancelled");

        const updateCancelled = await request(baseUrl, "/api/v1/interviews/10", {
            method: "PATCH",
            body: { interviewType: "On-site" }
        });
        assert.equal(updateCancelled.response.status, 409);
        assert.equal(updateCancelled.body.error.code, "INTERVIEW_ALREADY_CANCELLED");
    });
});

test("feedback updates do not run scheduling conflict checks", async () => {
    const currentInterview = {
        interviewId: 10,
        interviewStatus: "Scheduled",
        interviewDate: new Date(Date.now() + 60 * 60 * 1000),
        durationMinutes: 45,
        interviewerEmployeeId: 9
    };
    stubTransaction({
        interview: {
            findUnique: async () => currentInterview,
            update: async ({ data }) => ({ ...currentInterview, ...data }),
            findMany: async () => {
                throw new Error("Feedback-only updates must not check schedule conflicts");
            }
        }
    });

    await withApi(["HR Officer"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/interviews/10", {
            method: "PATCH",
            body: { feedback: "Strong technical discussion" }
        });
        assert.equal(result.response.status, 200);
        assert.equal(result.body.data.feedback, "Strong technical discussion");
    });
});

test("completed interviews cannot be cancelled", async () => {
    stubTransaction({
        interview: {
            findUnique: async () => ({ interviewStatus: "Completed" })
        }
    });

    await withApi(["HR Manager"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/interviews/9/cancel", { method: "PATCH" });
        assert.equal(result.response.status, 409);
        assert.equal(result.body.error.code, "INVALID_STATUS_TRANSITION");
    });
});

test("vacancies with applications cannot be deleted", async () => {
    let deletes = 0;
    stubTransaction({
        jobVacancy: {
            findUnique: async () => ({ vacancyId: 3 }),
            delete: async () => {
                deletes += 1;
            }
        },
        jobApplication: {
            count: async () => 1
        }
    });

    await withApi(["System Admin"], async (baseUrl) => {
        const result = await request(baseUrl, "/api/v1/job-vacancies/3", { method: "DELETE" });
        assert.equal(result.response.status, 409);
        assert.equal(result.body.error.code, "VACANCY_HAS_APPLICATIONS");
        assert.equal(deletes, 0);
    });
});

test("database errors return a sanitized API error", async () => {
    stub(prisma.jobVacancy, "findUnique", async () => {
        throw new Error("sensitive database details");
    });

    const originalConsoleError = console.error;
    console.error = () => {};
    try {
        await withApi(null, async (baseUrl) => {
            const result = await request(baseUrl, "/api/v1/job-vacancies/1");
            assert.equal(result.response.status, 500);
            assert.deepEqual(result.body.error, {
                code: "INTERNAL_SERVER_ERROR",
                message: "An unexpected error occurred"
            });
            assert.equal(JSON.stringify(result.body).includes("sensitive"), false);
        });
    } finally {
        console.error = originalConsoleError;
    }
});

test("application middleware reports invalid JSON and oversized requests consistently", async () => {
    const apiApp = require("../src/app");
    const server = apiApp.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
        const invalidJson = await fetch(`${baseUrl}/api/v1/job-applications`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{invalid"
        });
        assert.equal(invalidJson.status, 400);
        assert.equal((await invalidJson.json()).error.code, "INVALID_JSON");

        const oversized = await fetch(`${baseUrl}/api/v1/job-applications`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ value: "x".repeat(33 * 1024) })
        });
        assert.equal(oversized.status, 413);
        assert.equal((await oversized.json()).error.code, "REQUEST_TOO_LARGE");
    } finally {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
    }
});

test("rate limiter enforces per-source limits and reports retry information", () => {
    const middleware = createRateLimiter({ windowMs: 60000, max: 1 });
    const createResponse = () => ({
        headers: {},
        statusCode: 0,
        body: null,
        set(name, value) {
            this.headers[name] = value;
            return this;
        },
        status(value) {
            this.statusCode = value;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    });
    const requestFor = (remoteAddress) => ({ socket: { remoteAddress } });
    const next = () => {};
    const first = createResponse();
    middleware(requestFor("192.0.2.1"), first, next);
    assert.equal(first.statusCode, 0);

    const second = createResponse();
    middleware(requestFor("192.0.2.1"), second, next);
    assert.equal(second.statusCode, 429);
    assert.ok(second.headers["Retry-After"]);
    assert.equal(second.body.error.code, "RATE_LIMITED");

    const otherAddress = createResponse();
    middleware(requestFor("192.0.2.2"), otherAddress, next);
    assert.equal(otherAddress.statusCode, 0);
});
});

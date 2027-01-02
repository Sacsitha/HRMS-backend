const assert = require("node:assert/strict");
const { test } = require("node:test");
const prisma = require("../src/config/prisma");
const {
    cancelInterview,
    scheduleInterview,
    updateInterview
} = require("../src/controllers/interviewController");

function createResponse() {
    return {
        statusCode: 200,
        body: null,
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

async function withPrismaMocks(mocks, run) {
    const originalTransaction = prisma.$transaction;
    const originals = [];

    for (const [model, methods] of Object.entries(mocks)) {
        for (const [method, implementation] of Object.entries(methods)) {
            originals.push([prisma[model], method, prisma[model][method]]);
            prisma[model][method] = implementation;
        }
    }
    prisma.$transaction = async (callback, options) => {
        withPrismaMocks.transactionOptions = options;
        return callback(prisma);
    };

    try {
        await run();
    } finally {
        prisma.$transaction = originalTransaction;
        for (const [model, method, implementation] of originals) {
            model[method] = implementation;
        }
    }
}

const validSchedule = {
    applicationId: 7,
    interviewerEmployeeId: 12,
    interviewDate: "2027-04-12T10:00:00Z",
    interviewType: "  Panel interview  ",
};

test("schedules an interview transactionally and defaults its duration", async () => {
    let created;
    let transactionOptions;
    await withPrismaMocks({
        jobApplication: {
            findUnique: async () => ({ applicationId: 7 })
        },
        interview: {
            findMany: async () => [],
            create: async ({ data, include }) => {
                created = { data, include };
                return { interviewId: 31, ...data };
            }
        }
    }, async () => {
        prisma.$transaction = async (callback, options) => {
            transactionOptions = options;
            return callback(prisma);
        };
        const response = createResponse();
        await scheduleInterview({ body: validSchedule }, response);

        assert.equal(response.statusCode, 201);
        assert.equal(response.body.success, true);
        assert.equal(created.data.interviewType, "Panel interview");
        assert.equal(created.data.durationMinutes, 60);
        assert.equal(created.data.interviewDate.toISOString(), "2027-04-12T10:00:00.000Z");
        assert.equal(created.include.application.include.candidate, true);
        assert.equal(transactionOptions.isolationLevel, "Serializable");
    });
});

test("rejects invalid interview input before accessing Prisma", async () => {
    let queryCalled = false;
    await withPrismaMocks({
        jobApplication: {
            findUnique: async () => { queryCalled = true; }
        }
    }, async () => {
        const response = createResponse();
        await scheduleInterview({
            body: { ...validSchedule, interviewDate: "2027-02-30T10:00:00Z" }
        }, response);

        assert.equal(response.statusCode, 400);
        assert.equal(response.body.error.code, "VALIDATION_ERROR");
        assert.equal(queryCalled, false);
    });
});

test("rejects missing applications and overlapping interviewer schedules", async () => {
    await withPrismaMocks({
        jobApplication: {
            findUnique: async () => null
        },
        interview: {
            findMany: async () => [],
            create: async () => assert.fail("A missing application must not create an interview.")
        }
    }, async () => {
        const response = createResponse();
        await scheduleInterview({ body: validSchedule }, response);
        assert.equal(response.statusCode, 404);
        assert.equal(response.body.error.code, "APPLICATION_NOT_FOUND");
    });

    await withPrismaMocks({
        jobApplication: {
            findUnique: async () => ({ applicationId: 7 })
        },
        interview: {
            findMany: async () => [{
                interviewDate: new Date("2027-04-12T10:30:00Z"),
                durationMinutes: 30
            }],
            create: async () => assert.fail("Conflicting interviews must not be created.")
        }
    }, async () => {
        const response = createResponse();
        await scheduleInterview({ body: validSchedule }, response);
        assert.equal(response.statusCode, 409);
        assert.equal(response.body.error.code, "INTERVIEW_CONFLICT");
    });
});

test("updates a scheduled interview and excludes it from conflict checks", async () => {
    let update;
    let conflictQuery;
    await withPrismaMocks({
        interview: {
            findUnique: async () => ({
                interviewId: 31,
                interviewStatus: "Scheduled",
                interviewDate: new Date("2027-04-12T10:00:00Z"),
                durationMinutes: 60,
                interviewerEmployeeId: 12
            }),
            findMany: async (query) => {
                conflictQuery = query;
                return [];
            },
            update: async (query) => {
                update = query;
                return { interviewId: 31, ...query.data };
            }
        }
    }, async () => {
        const response = createResponse();
        await updateInterview({
            params: { interviewId: "31" },
            body: { interviewType: "Technical" }
        }, response);

        assert.equal(response.statusCode, 200);
        assert.equal(update.data.interviewType, "Technical");
        assert.equal(conflictQuery.where.interviewId.not, 31);
    });
});

test("rejects invalid updates and prevents changing cancelled interviews", async () => {
    let queryCalled = false;
    await withPrismaMocks({
        interview: {
            findUnique: async () => {
                queryCalled = true;
                return { interviewStatus: "Cancelled" };
            }
        }
    }, async () => {
        const invalidResponse = createResponse();
        await updateInterview({
            params: { interviewId: "0" },
            body: { interviewType: "Technical" }
        }, invalidResponse);
        assert.equal(invalidResponse.statusCode, 400);
        assert.equal(queryCalled, false);

        const cancelledResponse = createResponse();
        await updateInterview({
            params: { interviewId: "31" },
            body: { interviewType: "Technical" }
        }, cancelledResponse);
        assert.equal(cancelledResponse.statusCode, 409);
        assert.equal(cancelledResponse.body.error.code, "INTERVIEW_ALREADY_CANCELLED");
    });
});

test("cancels a scheduled interview and reports missing or already-cancelled records", async () => {
    let status;
    await withPrismaMocks({
        interview: {
            updateMany: async () => ({ count: 1 }),
            findUnique: async () => ({ interviewId: 31, interviewStatus: status })
        }
    }, async () => {
        status = "Cancelled";
        const response = createResponse();
        await cancelInterview({ params: { interviewId: "31" } }, response);
        assert.equal(response.statusCode, 200);
        assert.equal(response.body.data.interviewStatus, "Cancelled");
    });

    await withPrismaMocks({
        interview: {
            updateMany: async () => ({ count: 0 }),
            findUnique: async () => ({ interviewStatus: "Cancelled" })
        }
    }, async () => {
        const response = createResponse();
        await cancelInterview({ params: { interviewId: "31" } }, response);
        assert.equal(response.statusCode, 409);
        assert.equal(response.body.error.code, "INTERVIEW_ALREADY_CANCELLED");
    });

    await withPrismaMocks({
        interview: {
            updateMany: async () => ({ count: 0 }),
            findUnique: async () => null
        }
    }, async () => {
        const response = createResponse();
        await cancelInterview({ params: { interviewId: "31" } }, response);
        assert.equal(response.statusCode, 404);
        assert.equal(response.body.error.code, "NOT_FOUND");
    });
});

test("maps Prisma not-found failures to a safe client response", async () => {
    await withPrismaMocks({}, async () => {
        prisma.$transaction = async () => {
            throw Object.assign(new Error("private database details"), { code: "P2025" });
        };
        const response = createResponse();
        await updateInterview({
            params: { interviewId: "31" },
            body: { interviewType: "Technical" }
        }, response);

        assert.equal(response.statusCode, 404);
        assert.equal(response.body.error.message, "Interview not found");
        assert.equal(JSON.stringify(response.body).includes("private database details"), false);
    });
});

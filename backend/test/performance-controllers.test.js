const test = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../src/config/prisma");
const { createGoal, getGoals } = require("../src/controllers/performanceGoal.controller");
const {
  createEvaluation,
  getEvaluationById,
} = require("../src/controllers/performanceEvaluation.controller");
const { updateEvaluation } = require("../src/controllers/evaluationRating.controller");
const {
  submitEvaluation,
  deleteEvaluation,
} = require("../src/controllers/evaluationSubmit.controller");
const { createFeedback } = require("../src/controllers/performanceFeedback.controller");
const { getEmployeeHistory, buildEvaluationFilters } = require("../src/controllers/performanceHistory.controller");
const { updateGoalStatus } = require("../src/controllers/goalTracking.controller");
const { updateFeedback } = require("../src/controllers/performanceFeedback.controller");
const { parseDateOnly } = require("../src/utils/requestValidation");

const permissions = [
  "performance:goals:read",
  "performance:goals:write",
  "performance:evaluations:read",
  "performance:evaluations:write",
  "performance:history:read",
  "performance:feedback:read",
  "performance:feedback:write",
];

const makeRequest = ({ body = {}, params = {}, query = {}, employeeIds = [7], employeeId = 2 } = {}) => ({
  body,
  params,
  query,
  performancePrincipal: {
    verified: true,
    userId: 12,
    employeeId,
    employeeIds,
    permissions,
  },
});

const invoke = async (handler, req) => {
  const result = { statusCode: 200, body: undefined, error: undefined };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  await handler(req, res, (error) => {
    result.error = error;
  });
  return result;
};

const withPrisma = async (mocks, run) => {
  const originals = [];
  for (const [model, methods] of Object.entries(mocks)) {
    if (typeof methods === "function") {
      originals.push([prisma, model, prisma[model]]);
      prisma[model] = methods;
      continue;
    }
    for (const [method, implementation] of Object.entries(methods)) {
      originals.push([prisma[model], method, prisma[model][method]]);
      prisma[model][method] = implementation;
    }
  }
  try {
    await run();
  } finally {
    for (const [model, method, original] of originals) model[method] = original;
  }
};

test("goal creation uses verified actor identity and rejects mass-assigned fields", async () => {
  let saved;
  await withPrisma({
    employee: {
      findUnique: async ({ where }) => ({ employeeId: where.employeeId }),
    },
    performanceGoal: {
      create: async ({ data }) => {
        saved = data;
        return { goalId: 3, ...data };
      },
    },
  }, async () => {
    const result = await invoke(createGoal, makeRequest({
      body: {
        employeeId: 7,
        title: "Improve customer response time",
        description: "Reduce the average response time.",
        startDate: "2026-01-01",
        dueDate: "2026-03-31",
      },
    }));
    assert.equal(result.statusCode, 201);
    assert.equal(saved.assignedBy, 2);

    const spoofed = await invoke(createGoal, makeRequest({
      body: {
        employeeId: 7,
        assignedBy: 99,
        title: "Spoofed actor",
        startDate: "2026-01-01",
        dueDate: "2026-03-31",
      },
    }));
    assert.equal(spoofed.error.statusCode, 422);
  });

});

test("review creation rejects a manager attempting to submit for themselves", async () => {
  let employeeLookupCalled = false;
  await withPrisma({
    employee: {
      findUnique: async () => {
        employeeLookupCalled = true;
        return { employeeId: 2 };
      },
    },
  }, async () => {
    const req = makeRequest({
      body: { employeeId: 2, periodLabel: "2026-Q4" },
      employeeIds: [2],
    });
    const result = await invoke(createEvaluation, req);
    assert.equal(result.error.statusCode, 403);
    assert.equal(result.error.code, "SELF_REVIEW_FORBIDDEN");
    assert.equal(employeeLookupCalled, false);
  });
});
test("goal collection is employee-scoped and requires an employee filter", async () => {
  let query;
  await withPrisma({
    employee: {
      findUnique: async ({ where }) => ({ employeeId: where.employeeId }),
    },
    performanceGoal: {
      findMany: async (args) => { query = args; return []; },
      count: async () => 0,
    },
  }, async () => {
    const result = await invoke(getGoals, makeRequest({ query: { employeeId: "7" } }));
    assert.equal(result.statusCode, 200);
    assert.deepEqual(query.where, { employeeId: 7 });

    const unfiltered = await invoke(getGoals, makeRequest());
    assert.equal(unfiltered.error.statusCode, 400);
  });
});

test("evaluation creation records the verified evaluator", async () => {
  let saved;
  await withPrisma({
    employee: {
      findUnique: async ({ where }) => ({ employeeId: where.employeeId }),
    },
    performanceEvaluation: {
      findUnique: async () => null,
      create: async ({ data }) => {
        saved = data;
        return { evaluationId: 4, ...data };
      },
    },
  }, async () => {
    const result = await invoke(createEvaluation, makeRequest({
      body: { employeeId: 7, periodLabel: "2026-Q4" },
    }));
    assert.equal(result.statusCode, 201);
    assert.equal(saved.evaluatedBy, 2);
    assert.equal(saved.overallRating, 0);
  });
});

test("duplicate employee-period evaluations are rejected", async () => {
  let createCalled = false;
  await withPrisma({
    employee: { findUnique: async ({ where }) => ({ employeeId: where.employeeId }) },
    performanceEvaluation: {
      findUnique: async () => ({ evaluationId: 2 }),
      create: async () => {
        createCalled = true;
        return {};
      },
    },
  }, async () => {
    const result = await invoke(createEvaluation, makeRequest({
      body: { employeeId: 7, periodLabel: "2026-Q4" },
    }));
    assert.equal(result.error.statusCode, 409);
    assert.equal(createCalled, false);
  });
});

test("rating validation rejects out-of-range scores before database access", async () => {
  let transactionStarted = false;
  await withPrisma({
    $transaction: async () => {
      transactionStarted = true;
      throw new Error("unexpected transaction");
    },
  }, async () => {
    const result = await invoke(updateEvaluation, makeRequest({
      params: { id: "9" },
      body: { teamwork: 6 },
    }));
    assert.equal(result.error.statusCode, 422);
    assert.equal(transactionStarted, false);
  });
});

test("rating update is transactionally rejected if finalization wins the race", async () => {
  let updateCalled = false;
  let transactionOptions;
  const tx = {
    performanceEvaluation: {
      findUnique: async () => ({
        evaluationId: 9,
        employeeId: 7,
        evaluatedBy: 2,
        status: "Draft",
        workQuality: 3,
        productivity: 3,
        teamwork: 3,
        communication: 3,
      }),
      updateMany: async () => {
        updateCalled = true;
        return { count: 0 };
      },
    },
    employee: { findUnique: async ({ where }) => ({ employeeId: where.employeeId }) },
  };
  await withPrisma({
    $transaction: async (callback, options) => {
      transactionOptions = options;
      return callback(tx);
    },
  }, async () => {
    const result = await invoke(updateEvaluation, makeRequest({
      params: { id: "9" },
      body: { workQuality: 5 },
    }));
    assert.equal(result.error.statusCode, 409);
    assert.equal(updateCalled, true);
    assert.deepEqual(transactionOptions, { isolationLevel: "Serializable" });
  });
});

test("evaluation finalization requires all ratings and atomically submits a complete draft", async () => {
  let updateData;
  let state = {
    evaluationId: 10,
    employeeId: 7,
    evaluatedBy: 2,
    status: "Draft",
    workQuality: 4,
    productivity: 3,
    teamwork: 5,
    communication: 4,
  };
  const tx = {
    performanceEvaluation: {
      findUnique: async () => ({ ...state }),
      updateMany: async ({ where, data }) => {
        assert.deepEqual(where, { evaluationId: 10, status: "Draft" });
        updateData = data;
        state = { ...state, ...data };
        return { count: 1 };
      },
    },
    employee: { findUnique: async ({ where }) => ({ employeeId: where.employeeId }) },
  };
  await withPrisma({
    $transaction: async (callback, options) => {
      assert.deepEqual(options, { isolationLevel: "Serializable" });
      return callback(tx);
    },
  }, async () => {
    const result = await invoke(submitEvaluation, makeRequest({ params: { id: "10" } }));
    assert.equal(result.statusCode, 200);
    assert.equal(updateData.status, "Submitted");
    assert.ok(updateData.submittedAt instanceof Date);
    assert.equal(result.body.data.status, "Submitted");
  });
});

test("goal creation rejects due dates preceding start dates", async () => {
  let createCalled = false;
  await withPrisma({
    employee: { findUnique: async ({ where }) => ({ employeeId: where.employeeId }) },
    performanceGoal: {
      create: async () => {
        createCalled = true;
        return {};
      },
    },
  }, async () => {
    const result = await invoke(createGoal, makeRequest({
      body: {
        employeeId: 7,
        title: "Invalid dates",
        startDate: "2026-03-01",
        dueDate: "2026-02-28",
      },
    }));
    assert.equal(result.error.statusCode, 422);
    assert.equal(createCalled, false);
  });
});

test("submitted evaluations cannot be deleted", async () => {
  let deleteCalled = false;
  const tx = {
    performanceEvaluation: {
      findUnique: async () => ({
        evaluationId: 11,
        employeeId: 7,
        evaluatedBy: 2,
        status: "Submitted",
      }),
      deleteMany: async () => {
        deleteCalled = true;
        return { count: 1 };
      },
    },
    employee: { findUnique: async ({ where }) => ({ employeeId: where.employeeId }) },
  };
  await withPrisma({
    $transaction: async (callback) => callback(tx),
  }, async () => {
    const result = await invoke(deleteEvaluation, makeRequest({ params: { id: "11" } }));
    assert.equal(result.error.statusCode, 409);
    assert.equal(deleteCalled, false);
  });
});

test("goal status transitions cannot skip the existing workflow", async () => {
  let updateCalled = false;
  await withPrisma({
    employee: { findUnique: async ({ where }) => ({ employeeId: where.employeeId }) },
    performanceGoal: {
      findUnique: async () => ({ goalId: 6, employeeId: 7, status: "NotStarted" }),
      updateMany: async () => {
        updateCalled = true;
        return { count: 1 };
      },
    },
  }, async () => {
    const result = await invoke(updateGoalStatus, makeRequest({
      params: { id: "6" },
      body: { status: "Completed" },
    }));
    assert.equal(result.error.statusCode, 409);
    assert.equal(updateCalled, false);
  });
});

test("feedback author is derived from the verified employee, never from the body", async () => {
  let saved;
  const transaction = async (callback) => callback({
    performanceFeedback: {
      create: async ({ data }) => {
        saved = data;
        return { feedbackId: 5, ...data };
      },
    },
  });
  await withPrisma({
    employee: {
      findUnique: async ({ where }) => ({ employeeId: where.employeeId }),
    },
    $transaction: transaction,
    performanceFeedback: { create: async () => { throw new Error("unexpected direct create"); } },
  }, async () => {
    const result = await invoke(createFeedback, makeRequest({
      body: { employeeId: 7, comment: "Clear communication this quarter." },
    }));
    assert.equal(result.statusCode, 201);
    assert.equal(saved.givenBy, 2);

    const spoofed = await invoke(createFeedback, makeRequest({
      body: { employeeId: 7, givenBy: 99, comment: "Spoofed author." },
    }));
    assert.equal(spoofed.error.statusCode, 422);
  });
});

test("feedback cannot be modified by a different scoped employee", async () => {
  let transactionStarted = false;
  await withPrisma({
    employee: { findUnique: async ({ where }) => ({ employeeId: where.employeeId }) },
    performanceFeedback: {
      findUnique: async () => ({
        feedbackId: 13,
        employeeId: 7,
        givenBy: 5,
        evaluation: null,
      }),
    },
    $transaction: async () => {
      transactionStarted = true;
      throw new Error("unexpected transaction");
    },
  }, async () => {
    const result = await invoke(updateFeedback, makeRequest({
      params: { id: "13" },
      body: { comment: "Change by another employee." },
    }));
    assert.equal(result.error.statusCode, 403);
    assert.equal(transactionStarted, false);
  });
});

test("history hides notes and feedback without explicit capabilities", async () => {
  let evaluationArgs;
  await withPrisma({
    employee: {
      findUnique: async () => ({ employeeId: 7 }),
    },
    performanceEvaluation: {
      findMany: async (args) => { evaluationArgs = args; return []; },
      count: async () => 0,
      aggregate: async () => ({ _avg: { overallRating: null } }),
    },
    performanceGoal: { groupBy: async () => [] },
  }, async () => {
    const req = makeRequest({ params: { employeeId: "7" } });
    req.performancePrincipal.permissions = ["performance:history:read"];
    const result = await invoke(getEmployeeHistory, req);
    assert.equal(result.statusCode, 200);
    assert.equal(evaluationArgs.where.status, "Submitted");
    assert.equal(evaluationArgs.select.strengths, false);
    assert.equal(evaluationArgs.select.improvementAreas, false);
    assert.equal(evaluationArgs.select.feedbacks, undefined);
    assert.equal(result.body.data.summary.feedbackCounts, null);
  });
});

test("history filters are limited to submitted records and reject draft bypasses", () => {
  const where = buildEvaluationFilters(7, {
    from: "2026-01-01",
    to: "2026-01-31",
    periodLabel: "2026-Q1",
  });
  assert.equal(where.status, "Submitted");
  assert.equal(where.createdAt.gte.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(where.createdAt.lte.toISOString(), "2026-01-31T23:59:59.999Z");
  assert.throws(
    () => buildEvaluationFilters(7, { includeDrafts: "true" }),
    { statusCode: 422 }
  );
});

test("draft evaluator notes are hidden from ordinary evaluation readers", async () => {
  await withPrisma({
    performanceEvaluation: {
      findUnique: async () => ({
        evaluationId: 14,
        employeeId: 7,
        status: "Submitted",
        strengths: "private",
        improvementAreas: "private",
        overallRating: 4,
      }),
    },
  }, async () => {
    const req = makeRequest({ params: { id: "14" } });
    req.performancePrincipal.permissions = ["performance:evaluations:read"];
    const result = await invoke(getEvaluationById, req);
    assert.equal(result.statusCode, 200);
    assert.equal("strengths" in result.body.data, false);
    assert.equal("improvementAreas" in result.body.data, false);
  });
});

test("date-only validation rejects rollover and noncanonical date strings", () => {
  assert.throws(() => parseDateOnly("2026-02-31", "dueDate"), { statusCode: 422 });
  assert.throws(() => parseDateOnly("01/02/2026", "dueDate"), { statusCode: 422 });
  assert.equal(parseDateOnly("2026-02-28", "dueDate").toISOString(), "2026-02-28T00:00:00.000Z");
});

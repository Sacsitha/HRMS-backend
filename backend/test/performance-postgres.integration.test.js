const test = require("node:test");
const assert = require("node:assert/strict");

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const isIsolatedTestDatabase = (() => {
  if (!testDatabaseUrl) return false;
  const url = new URL(testDatabaseUrl);
  return /test/i.test(url.pathname) || /test/i.test(url.searchParams.get("schema") || "");
})();

test("PostgreSQL performance constraints and finalization concurrency", {
  skip: !isIsolatedTestDatabase
    ? "Set TEST_DATABASE_URL to a dedicated database or schema containing 'test' and apply migrations"
    : false,
}, async () => {
  const { PrismaClient } = require("@prisma/client");
  const client = new PrismaClient({ datasources: { db: { url: testDatabaseUrl } } });
  let employeeId;
  let evaluationId;
  try {
    await client.$connect();
    const employee = await client.employee.create({ data: {} });
    employeeId = employee.employeeId;
    const evaluation = await client.performanceEvaluation.create({
      data: {
        employeeId,
        periodLabel: `integration-${Date.now()}`,
        workQuality: 3,
        productivity: 3,
        teamwork: 3,
        communication: 3,
        overallRating: 3,
      },
    });
    evaluationId = evaluation.evaluationId;

    const [submission, lateRating] = await Promise.all([
      client.performanceEvaluation.updateMany({
        where: { evaluationId, status: "Draft" },
        data: { status: "Submitted", submittedAt: new Date() },
      }),
      client.performanceEvaluation.updateMany({
        where: { evaluationId, status: "Draft" },
        data: { teamwork: 5 },
      }),
    ]);

    const persisted = await client.performanceEvaluation.findUnique({ where: { evaluationId } });
    assert.equal(submission.count + lateRating.count >= 1, true);
    assert.equal(persisted.status, "Submitted");

    const duplicate = await client.performanceEvaluation.create({
      data: {
        employeeId,
        periodLabel: evaluation.periodLabel,
        workQuality: 1,
        productivity: 1,
        teamwork: 1,
        communication: 1,
        overallRating: 1,
      },
    }).then(() => null, (error) => error);
    assert.equal(duplicate && duplicate.code, "P2002");
  } finally {
    if (evaluationId !== undefined) {
      await client.performanceFeedback.deleteMany({ where: { evaluationId } });
      await client.performanceEvaluation.deleteMany({ where: { evaluationId } });
    }
    if (employeeId !== undefined) {
      await client.performanceGoal.deleteMany({ where: { employeeId } });
      await client.performanceFeedback.deleteMany({ where: { employeeId } });
      await client.employee.delete({ where: { employeeId } });
    }
    await client.$disconnect();
  }
});

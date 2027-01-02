const test = require("node:test");
const assert = require("node:assert/strict");
const { Prisma } = require("@prisma/client");
const prisma = require("../src/config/prisma");
const { getPayroll, validatePayroll, parseMonth } = require("../src/controllers/payroll.controller");

const invoke = async (handler, req) => {
  const result = { statusCode: 200, body: undefined, error: undefined };
  const res = {
    status(statusCode) {
      result.statusCode = statusCode;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  await handler(req, res, (error) => { result.error = error; });
  return result;
};

test("payroll summary is calculated from database rows on the server", async () => {
  const originalFindMany = prisma.payrollRecord.findMany;
  const records = [
    {
      payrollRecordId: 1,
      employeeId: 7,
      payrollMonth: new Date("2026-10-01T00:00:00.000Z"),
      employee: { fullName: "Sample Employee Alpha" },
      basic: new Prisma.Decimal("100.00"),
      allowances: new Prisma.Decimal("0.00"),
      deductions: new Prisma.Decimal("10.00"),
      netPay: new Prisma.Decimal("90.00"),
      status: "Pending",
      validationFlags: [],
      validatedAt: null,
      isSample: true,
    },
    {
      payrollRecordId: 2,
      employeeId: 7,
      payrollMonth: new Date("2026-10-01T00:00:00.000Z"),
      employee: { fullName: "Sample Employee Alpha" },
      basic: new Prisma.Decimal("100.00"),
      allowances: new Prisma.Decimal("0.00"),
      deductions: new Prisma.Decimal("10.00"),
      netPay: new Prisma.Decimal("80.00"),
      status: "Pending",
      validationFlags: [{ code: "NET_PAY_MISMATCH", reason: "Net pay does not match." }],
      validatedAt: new Date("2026-10-10T00:00:00.000Z"),
      isSample: true,
    },
    {
      payrollRecordId: 3,
      employeeId: 9,
      payrollMonth: new Date("2026-10-01T00:00:00.000Z"),
      employee: { fullName: "Sample Employee Beta" },
      basic: new Prisma.Decimal("50.00"),
      allowances: new Prisma.Decimal("0.00"),
      deductions: new Prisma.Decimal("0.00"),
      netPay: new Prisma.Decimal("50.00"),
      status: "Rejected",
      validationFlags: [{ code: "OLD", reason: "Retained decision history." }],
      validatedAt: new Date("2026-10-10T00:00:00.000Z"),
      isSample: false,
    },
  ];
  prisma.payrollRecord.findMany = async ({ distinct }) => (
    distinct ? [{ payrollMonth: new Date("2026-10-01T00:00:00.000Z") }] : records
  );
  try {
    const result = await invoke(getPayroll, {
      query: { month: "2026-10" },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.statusCode, 200);
    assert.equal(result.body.data.summary.totalPayroll, "170.00");
    assert.equal(result.body.data.summary.employeesProcessed, 1);
    assert.equal(result.body.data.summary.flaggedRecords, 1);
    assert.equal(result.body.data.hasSampleData, true);
    assert.equal(result.body.data.items.length, 3);
    assert.equal(result.body.data.items[2].status, "Rejected");
  } finally {
    prisma.payrollRecord.findMany = originalFindMany;
  }
});

test("payroll validation rejects client-supplied amounts and totals", async () => {
  const originalTransaction = prisma.$transaction;
  let transactionStarted = false;
  prisma.$transaction = async () => {
    transactionStarted = true;
    throw new Error("Untrusted payroll amounts must be rejected before database validation.");
  };
  try {
    const result = await invoke(validatePayroll, {
      body: { month: "2026-10", netPay: "1.00", totalPayroll: "1.00" },
    });
    assert.equal(result.error.code, "VALIDATION_ERROR");
    assert.equal(transactionStarted, false);
  } finally {
    prisma.$transaction = originalTransaction;
  }
});

test("payroll month accepts YYYY-MM only", () => {
  assert.equal(parseMonth("2026-10"), "2026-10");
  assert.throws(() => parseMonth("2026-13"), { code: "INVALID_PAYROLL_MONTH" });
  assert.throws(() => parseMonth("October 2026"), { code: "INVALID_PAYROLL_MONTH" });
});

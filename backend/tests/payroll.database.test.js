const assert = require("node:assert/strict");
const test = require("node:test");
const { PrismaClient } = require("@prisma/client");

const getSafeTestUrl = () => {
  if (process.env.RUN_PAYROLL_DB_TESTS !== "1" || !process.env.TEST_DATABASE_URL) return null;
  try {
    const url = new URL(process.env.TEST_DATABASE_URL);
    const databaseName = decodeURIComponent(url.pathname.slice(1));
    if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") return null;
    if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) return null;
    if (databaseName.toLowerCase() !== "hrms_payroll_test") return null;
    return url.toString();
  } catch {
    return null;
  }
};

const testDatabaseUrl = getSafeTestUrl();

test("isolated PostgreSQL enforces Payroll uniqueness and conditional status updates", {
  skip: testDatabaseUrl
    ? false
    : "Requires RUN_PAYROLL_DB_TESTS=1 and local TEST_DATABASE_URL database hrms_payroll_test",
}, async () => {
  const db = new PrismaClient({ datasources: { db: { url: testDatabaseUrl } } });
  let employeeId;

  try {
    await db.$connect();
    const employee = await db.employee.create({ data: {} });
    employeeId = employee.employeeId;
    await db.salaryDetail.create({
      data: {
        employeeId,
        basicSalary: "1000.00",
        allowances: "0.00",
        deductions: "0.00",
        effectiveDate: new Date("2024-01-01T00:00:00.000Z"),
      },
    });

    const payrollData = {
      employeeId,
      payMonth: 1,
      payYear: 2024,
      basicSalary: "1000.00",
      allowances: "0.00",
      bonus: "0.00",
      grossSalary: "1000.00",
      epf: "0.00",
      tax: "0.00",
      otherDeductions: "0.00",
      totalDeductions: "0.00",
      netSalary: "1000.00",
    };
    const payrollAttempts = await Promise.allSettled([
      db.payroll.create({ data: payrollData }),
      db.payroll.create({ data: payrollData }),
    ]);
    const createdPayroll = payrollAttempts.find((result) => result.status === "fulfilled");
    const payrollId = createdPayroll?.value.payrollId;
    assert.equal(payrollAttempts.filter((result) => result.status === "fulfilled").length, 1);
    const duplicate = payrollAttempts.find((result) => result.status === "rejected");
    assert.equal(duplicate.reason.code, "P2002");
    await db.payrollAuditLog.create({
      data: {
        payrollId,
        action: "Created",
        newStatus: "Pending",
        performedBy: employeeId,
        note: "isolated payroll test",
      },
    });

    const statusAttempts = await Promise.all([
      db.payroll.updateMany({
        where: { payrollId, status: "Pending" },
        data: { status: "Paid", paidAt: new Date() },
      }),
      db.payroll.updateMany({
        where: { payrollId, status: "Pending" },
        data: { status: "Paid", paidAt: new Date() },
      }),
    ]);
    assert.deepEqual(statusAttempts.map((result) => result.count).sort(), [0, 1]);

    const payslipData = {
      payrollId,
      employeeId,
      payslipNumber: `PS-202401-${String(employeeId).padStart(4, "0")}`,
    };
    const payslip = await db.payslip.create({ data: payslipData });
    assert.ok(payslip.payslipId);
    await assert.rejects(
      db.payslip.create({ data: payslipData }),
      (error) => error.code === "P2002"
    );
  } finally {
    try {
      if (employeeId) {
        await db.$transaction(async (tx) => {
          await tx.payslip.deleteMany({ where: { employeeId } });
          const payrolls = await tx.payroll.findMany({
            where: { employeeId },
            select: { payrollId: true },
          });
          const payrollIds = payrolls.map((payroll) => payroll.payrollId);
          if (payrollIds.length) {
            await tx.payrollAuditLog.deleteMany({ where: { payrollId: { in: payrollIds } } });
          }
          await tx.payroll.deleteMany({ where: { employeeId } });
          await tx.salaryDetail.deleteMany({ where: { employeeId } });
          await tx.employee.delete({ where: { employeeId } });
        });
      }
    } finally {
      await db.$disconnect();
    }
  }
});

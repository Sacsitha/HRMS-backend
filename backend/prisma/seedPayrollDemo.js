require("dotenv").config();

const { PrismaClient } = require("@prisma/client");
const { hashPassword } = require("../src/utils/password");

const prisma = new PrismaClient();
const sampleEmployeeEmail = "sample-payroll-beta@example.invalid";
const sampleEmployees = [
  { email: "sample-payroll-alpha@example.invalid", fullName: "Sample Employee Alpha" },
  { email: "sample-payroll-beta@example.invalid", fullName: "Sample Employee Beta" },
  { email: "sample-payroll-gamma@example.invalid", fullName: "Sample Employee Gamma" },
  { email: "sample-payroll-delta@example.invalid", fullName: "Sample Employee Delta" },
  { email: "sample-payroll-epsilon@example.invalid", fullName: "Sample Employee Epsilon" },
];

const ensureSafeTarget = () => {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Payroll demo records can only be seeded when NODE_ENV=development.");
  }
  if (process.env.PAYROLL_SAMPLE_SEED_CONFIRM !== "YES") {
    throw new Error("Set PAYROLL_SAMPLE_SEED_CONFIRM=YES to seed payroll demo data.");
  }
  const password = process.env.PAYROLL_SAMPLE_EMPLOYEE_PASSWORD;
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw new Error("Set PAYROLL_SAMPLE_EMPLOYEE_PASSWORD to a password 8 to 128 characters long.");
  }
  const phone = process.env.PAYROLL_SAMPLE_EMPLOYEE_PHONE;
  if (typeof phone !== "string" || !/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new Error("Set PAYROLL_SAMPLE_EMPLOYEE_PHONE to an E.164 phone number for OTP delivery.");
  }
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required.");
  }
  const databaseUrl = new URL(process.env.DATABASE_URL);
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(databaseUrl.hostname)) {
    throw new Error("Payroll demo records may only be seeded into a local development database.");
  }
  return { password, phone };
};

const seedPayrollDemo = async () => {
  const { password, phone } = ensureSafeTarget();
  const passwordHash = await hashPassword(password);
  const existingSamples = await prisma.payrollRecord.count({ where: { isSample: true } });
  if (existingSamples > 0) {
    throw new Error("Payroll sample records already exist; refusing to create duplicate demo data.");
  }

  await prisma.$transaction(async (tx) => {
    const employees = [];
    for (const sample of sampleEmployees) {
      employees.push(await tx.employee.upsert({
        where: { email: sample.email },
        create: { ...sample, isActive: true },
        update: { fullName: sample.fullName, isActive: true },
        select: { employeeId: true, userId: true },
      }));
    }

    const betaEmployee = employees[1];
    if (betaEmployee.userId !== null) {
      const linkedUser = await tx.user.findUnique({
        where: { userId: betaEmployee.userId },
        select: { email: true },
      });
      if (linkedUser?.email !== sampleEmployeeEmail) {
        throw new Error("Sample Employee Beta is already linked to a different account.");
      }
    }

    const existingAccount = await tx.user.findUnique({
      where: { email: sampleEmployeeEmail },
      select: {
        userId: true,
        employee: { select: { employeeId: true } },
      },
    });
    if (existingAccount?.employee && existingAccount.employee.employeeId !== betaEmployee.employeeId) {
      throw new Error("The sample login email is already linked to a different employee.");
    }

    const employeeRole = await tx.role.upsert({
      where: { roleName: "Employee" },
      create: { roleName: "Employee", description: "Employee self-service" },
      update: {},
      select: { roleId: true },
    });
    const account = await tx.user.upsert({
      where: { email: sampleEmployeeEmail },
      create: { email: sampleEmployeeEmail, passwordHash },
      update: { passwordHash },
      select: { userId: true },
    });
    await tx.employee.update({
      where: { employeeId: betaEmployee.employeeId },
      data: { userId: account.userId, phone, isActive: true },
    });
    await tx.userRole.upsert({
      where: {
        userId_roleId: { userId: account.userId, roleId: employeeRole.roleId },
      },
      create: { userId: account.userId, roleId: employeeRole.roleId },
      update: {},
    });

    const sampleApprover = await tx.employee.upsert({
      where: { email: "sample-payroll-approver@example.invalid" },
      create: {
        email: "sample-payroll-approver@example.invalid",
        fullName: "Sample Payroll Approver",
        isActive: true,
      },
      update: { fullName: "Sample Payroll Approver", isActive: true },
      select: { employeeId: true },
    });

    const records = [
      [0, "2026-09-01", "85000.00", "0.00", "8500.00", "76500.00", "0.00", "0.00", "85000.00", "6800.00", "1700.00", "0.00"],
      [0, "2026-10-01", "85000.00", "0.00", "8500.00", "76500.00", "0.00", "0.00", "85000.00", "6800.00", "1700.00", "0.00"],
      [1, "2026-09-01", "25000.00", "0.00", "2000.00", "23000.00", "0.00", "0.00", "25000.00", "2000.00", "0.00", "0.00"],
      [1, "2026-10-01", "25000.00", "0.00", "2000.00", "21000.00", "0.00", "0.00", "25000.00", "2000.00", "0.00", "0.00"],
      [2, "2026-09-01", "80000.00", "0.00", "8000.00", "72000.00", "0.00", "0.00", "80000.00", "6400.00", "1600.00", "0.00"],
      [2, "2026-10-01", "80000.00", "0.00", "8000.00", "72000.00", "0.00", "0.00", "80000.00", "6400.00", "1600.00", "0.00"],
      [3, "2026-09-01", "60000.00", "0.00", "4800.00", "55200.00", "0.00", "0.00", "60000.00", "4800.00", "0.00", "0.00"],
      [3, "2026-10-01", "60000.00", "0.00", "19800.00", "40200.00", "0.00", "0.00", "60000.00", "4800.00", "0.00", "15000.00"],
      [4, "2026-09-01", "42000.00", "3000.00", "5000.00", "40000.00", "2500.00", "500.00", "45000.00", "3360.00", "1640.00", "0.00"],
      [4, "2026-10-01", "42000.00", "3000.00", "5000.00", "40000.00", "2500.00", "500.00", "45000.00", "3360.00", "1640.00", "0.00"],
    ];
    await tx.payrollRecord.createMany({
      data: records.map(([
        employeeIndex,
        payrollMonth,
        basic,
        allowances,
        deductions,
        netPay,
        transportAllowance,
        bonus,
        grossEarnings,
        epfDeduction,
        taxDeduction,
        otherDeductions,
      ]) => ({
        employeeId: employees[employeeIndex].employeeId,
        payrollMonth: new Date(`${payrollMonth}T00:00:00.000Z`),
        basic,
        allowances,
        deductions,
        netPay,
        transportAllowance,
        bonus,
        grossEarnings,
        epfDeduction,
        taxDeduction,
        otherDeductions,
        status: employeeIndex === 1 && payrollMonth === "2026-09-01" ? "Approved" : "Pending",
        isSample: true,
      })),
    });
    const approvedFixture = await tx.payrollRecord.findFirst({
      where: {
        employeeId: betaEmployee.employeeId,
        payrollMonth: new Date("2026-09-01T00:00:00.000Z"),
        status: "Approved",
        isSample: true,
      },
      select: { payrollRecordId: true },
    });
    if (!approvedFixture) {
      throw new Error("Unable to find the approved sample payslip for its audit record.");
    }
    await tx.payrollDecisionAudit.create({
      data: {
        payrollRecordId: approvedFixture.payrollRecordId,
        actorEmployeeId: sampleApprover.employeeId,
        action: "Approve",
        note: "Pre-approved fictional fixture for local My Payslip testing.",
      },
    });
  }, { isolationLevel: "Serializable" });
  console.log(`Created 10 fictional payroll sample records. Local employee login: ${sampleEmployeeEmail}.`);
};

seedPayrollDemo()
  .catch((error) => {
    console.error("Unable to seed payroll demo data:", error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

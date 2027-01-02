require("dotenv").config({ quiet: true });

const { PrismaClient } = require("@prisma/client");
const { hashPassword } = require("../src/utils/password");

const DATABASE_NAME = "hrms_dev_payroll2";
const accounts = [
  {
    email: "hr.manager@example.invalid",
    fullName: "Local HR Manager",
    roleName: "HR Manager",
    passwordVariable: "HRMS_DEV_HR_MANAGER_PASSWORD",
    phoneVariable: "HRMS_DEV_HR_MANAGER_PHONE",
  },
  {
    email: "payroll.employee@example.invalid",
    fullName: "Local Payroll Employee",
    roleName: "Employee",
    passwordVariable: "HRMS_DEV_EMPLOYEE_PASSWORD",
    phoneVariable: "HRMS_DEV_EMPLOYEE_PHONE",
  },
];

function getLocalConfiguration() {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Set NODE_ENV=development to create local test accounts.");
  }

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must target hrms_dev_payroll2.");
  }

  let databaseUrl;
  try {
    databaseUrl = new URL(process.env.DATABASE_URL);
  } catch {
    throw new Error("DATABASE_URL must target hrms_dev_payroll2.");
  }

  const databaseName = decodeURIComponent(databaseUrl.pathname.replace(/^\//, ""));
  if (
    databaseName !== DATABASE_NAME
    || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(databaseUrl.hostname)
  ) {
    throw new Error("This script only runs against loopback database hrms_dev_payroll2.");
  }

  return accounts.map((account) => {
    const password = process.env[account.passwordVariable];
    if (typeof password !== "string" || password.length < 12 || password.length > 128) {
      throw new Error(`${account.passwordVariable} must be 12 to 128 characters long.`);
    }

    const phone = process.env[account.phoneVariable];
    if (typeof phone !== "string" || !/^\+[1-9]\d{7,14}$/.test(phone)) {
      throw new Error(`${account.phoneVariable} must be a valid E.164 phone number.`);
    }

    return { ...account, password, phone };
  });
}

async function createLocalPayrollTestAccounts() {
  const configuredAccounts = getLocalConfiguration();
  const prisma = new PrismaClient();

  try {
    await prisma.$transaction(async (transaction) => {
      for (const account of configuredAccounts) {
        const existingUser = await transaction.user.findUnique({
          where: { email: account.email },
          select: { userId: true },
        });
        const existingEmployee = await transaction.employee.findUnique({
          where: { email: account.email },
          select: { employeeId: true },
        });
        if (existingUser || existingEmployee) {
          throw new Error(`Fixture email ${account.email} already exists; no accounts were created.`);
        }
      }

      const roles = new Map();
      for (const roleName of ["HR Manager", "Employee"]) {
        const role = await transaction.role.upsert({
          where: { roleName },
          create: {
            roleName,
            description: roleName === "HR Manager"
              ? "Manages HR operations"
              : "Employee self-service",
          },
          update: {},
          select: { roleId: true },
        });
        roles.set(roleName, role.roleId);
      }

      const created = [];
      for (const account of configuredAccounts) {
        const user = await transaction.user.create({
          data: {
            email: account.email,
            passwordHash: await hashPassword(account.password),
          },
          select: { userId: true },
        });
        const employee = await transaction.employee.create({
          data: {
            userId: user.userId,
            email: account.email,
            fullName: account.fullName,
            phone: account.phone,
            isActive: true,
          },
          select: { employeeId: true },
        });
        await transaction.userRole.create({
          data: { userId: user.userId, roleId: roles.get(account.roleName) },
        });
        created.push({ ...account, employeeId: employee.employeeId });
      }

      const manager = created.find(({ roleName }) => roleName === "HR Manager");
      const employee = created.find(({ roleName }) => roleName === "Employee");
      await transaction.employee.update({
        where: { employeeId: employee.employeeId },
        data: { managerId: manager.employeeId },
      });
    });

    console.log("Created the fictional HR Manager and Employee accounts in hrms_dev_payroll2.");
    console.log("No passwords or hashes were printed.");
  } finally {
    await prisma.$disconnect();
  }
}

createLocalPayrollTestAccounts().catch((error) => {
  console.error(`Unable to create local test accounts: ${error.message}`);
  process.exitCode = 1;
});

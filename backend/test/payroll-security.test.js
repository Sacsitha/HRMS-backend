const test = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../src/config/prisma");
const { getRolesForPermission } = require("../src/config/rolePermissions");
const authorizePermission = require("../src/middleware/authorizePermission");
const {
  approvePayroll,
  rejectPayroll,
} = require("../src/controllers/payroll.controller");

const runMiddleware = (middleware, req) => new Promise((resolve) => {
  middleware(req, {
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      resolve({ statusCode: this.statusCode, body });
    },
  }, (error) => resolve({ error }));
});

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

test("payroll permissions are granted only to the explicitly approved roles", () => {
  assert.deepEqual(getRolesForPermission("payroll:view"), ["HR Manager", "HR Officer"]);
  assert.deepEqual(getRolesForPermission("payroll:validate"), ["HR Manager", "HR Officer"]);
  assert.deepEqual(getRolesForPermission("payroll:approve"), ["HR Manager"]);
  assert.deepEqual(getRolesForPermission("payroll:reject"), ["HR Manager"]);
  assert.deepEqual(
    getRolesForPermission("payroll:self:read").sort(),
    ["Employee", "HR Manager", "HR Officer"],
  );
  assert.equal(getRolesForPermission("payroll:approve").includes("System Admin"), false);
  assert.equal(getRolesForPermission("payroll:view").includes("Department Manager"), false);
  assert.equal(getRolesForPermission("payroll:view").includes("Employee"), false);
});

test("payroll approval permission is checked against the database role assignment", async () => {
  const originalFindFirst = prisma.userRole.findFirst;
  try {
    prisma.userRole.findFirst = async ({ where }) => (
      where.role.roleName.in.includes("HR Officer") ? { userId: 12 } : null
    );
    const allowed = await runMiddleware(authorizePermission("payroll:view"), {
      auth: { userId: 12 },
    });
    assert.equal(allowed.error, undefined);

    const denied = await runMiddleware(authorizePermission("payroll:approve"), {
      auth: { userId: 12 },
    });
    assert.equal(denied.statusCode, 403);
  } finally {
    prisma.userRole.findFirst = originalFindFirst;
  }
});

test("a user cannot approve their own payroll record", async () => {
  const originalTransaction = prisma.$transaction;
  let recordUpdated = false;
  prisma.$transaction = async (callback) => callback({
    payrollRecord: {
      findUnique: async () => ({
        payrollRecordId: 5,
        employeeId: 7,
        status: "Pending",
        validationFlags: [],
        validatedAt: new Date(),
        validationThresholdPercent: "20",
      }),
      updateMany: async () => {
        recordUpdated = true;
        return { count: 1 };
      },
    },
    user: {
      findUnique: async () => ({ employee: { employeeId: 7 } }),
    },
    payrollDecisionAudit: {
      create: async () => { throw new Error("Audit must not be written for a self-approval"); },
    },
  });
  try {
    const result = await invoke(approvePayroll, {
      auth: { userId: 12 },
      params: { id: "5" },
      body: {},
    });
    assert.equal(result.error.code, "PAYROLL_SELF_DECISION_FORBIDDEN");
    assert.equal(recordUpdated, false);

    const selfRejection = await invoke(rejectPayroll, {
      auth: { userId: 12 },
      params: { id: "5" },
      body: { reason: "Self rejection must be blocked." },
    });
    assert.equal(selfRejection.error.code, "PAYROLL_SELF_DECISION_FORBIDDEN");
    assert.equal(recordUpdated, false);
  } finally {
    prisma.$transaction = originalTransaction;
  }
});

test("flagged approval requires confirmation and a note, then records an audit event", async () => {
  const originalTransaction = prisma.$transaction;
  const record = {
    payrollRecordId: 5,
    employeeId: 7,
    status: "Pending",
    validationFlags: [{ code: "NET_PAY_MISMATCH", reason: "Net pay does not match the components." }],
    validatedAt: new Date(),
    validationThresholdPercent: "20",
    basic: "100.00",
    allowances: "0.00",
    deductions: "0.00",
    netPay: "90.00",
    isSample: true,
    payrollMonth: new Date("2026-10-01T00:00:00.000Z"),
  };
  let savedAudit;
  let updateCount = 0;
  prisma.$transaction = async (callback) => callback({
    payrollRecord: {
      findUnique: async ({ include }) => (
        include ? { ...record, employee: { fullName: "Sample Employee" } } : record
      ),
      updateMany: async ({ data }) => {
        updateCount += 1;
        record.status = data.status;
        return { count: 1 };
      },
    },
    user: {
      findUnique: async () => ({ employee: { employeeId: 8 } }),
    },
    payrollDecisionAudit: {
      create: async ({ data }) => { savedAudit = data; },
    },
  });
  try {
    const req = {
      auth: { userId: 12 },
      params: { id: "5" },
      body: {},
    };
    const missingConfirmation = await invoke(approvePayroll, req);
    assert.equal(missingConfirmation.error.code, "PAYROLL_FLAGGED_APPROVAL_REQUIRES_NOTE");
    assert.equal(updateCount, 0);

    req.body = { confirmation: true, note: "Reviewed the net-pay discrepancy." };
    const approved = await invoke(approvePayroll, req);
    assert.equal(approved.statusCode, 200);
    assert.equal(approved.body.data.status, "Approved");
    assert.equal(savedAudit.action, "Approve");
    assert.equal(savedAudit.actorEmployeeId, 8);
    assert.equal(savedAudit.note, "Reviewed the net-pay discrepancy.");
  } finally {
    prisma.$transaction = originalTransaction;
  }
});

test("rejection requires a reason and saves the actor and reason in the audit", async () => {
  const originalTransaction = prisma.$transaction;
  const record = {
    payrollRecordId: 9,
    employeeId: 7,
    status: "Pending",
    validationFlags: [],
    validatedAt: new Date(),
    validationThresholdPercent: "20",
    basic: "100.00",
    allowances: "0.00",
    deductions: "0.00",
    netPay: "100.00",
    isSample: false,
    payrollMonth: new Date("2026-10-01T00:00:00.000Z"),
  };
  let savedAudit;
  prisma.$transaction = async (callback) => callback({
    payrollRecord: {
      findUnique: async ({ include }) => (
        include ? { ...record, employee: { fullName: "Sample Employee" } } : record
      ),
      updateMany: async ({ data }) => {
        record.status = data.status;
        return { count: 1 };
      },
    },
    user: {
      findUnique: async () => ({ employee: { employeeId: 8 } }),
    },
    payrollDecisionAudit: {
      create: async ({ data }) => { savedAudit = data; },
    },
  });
  try {
    const req = {
      auth: { userId: 12 },
      params: { id: "9" },
      body: {},
    };
    const missingReason = await invoke(rejectPayroll, req);
    assert.equal(missingReason.error.code, "VALIDATION_ERROR");
    assert.equal(record.status, "Pending");

    req.body = { reason: "Incorrect amount provided for review." };
    const rejected = await invoke(rejectPayroll, req);
    assert.equal(rejected.statusCode, 200);
    assert.equal(rejected.body.data.status, "Rejected");
    assert.equal(savedAudit.action, "Reject");
    assert.equal(savedAudit.actorEmployeeId, 8);
    assert.equal(savedAudit.reason, "Incorrect amount provided for review.");
  } finally {
    prisma.$transaction = originalTransaction;
  }
});

test("a threshold change requires revalidation before a payroll decision", async () => {
  const originalTransaction = prisma.$transaction;
  const originalThreshold = process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT;
  process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT = "25";
  prisma.$transaction = async (callback) => callback({
    payrollRecord: {
      findUnique: async () => ({
        payrollRecordId: 9,
        employeeId: 7,
        status: "Pending",
        validationFlags: [],
        validatedAt: new Date(),
        validationThresholdPercent: "20",
      }),
    },
    user: {
      findUnique: async () => ({ employee: { employeeId: 8 } }),
    },
  });
  try {
    const result = await invoke(rejectPayroll, {
      auth: { userId: 12 },
      params: { id: "9" },
      body: { reason: "Reviewed the payroll record." },
    });
    assert.equal(result.error.code, "PAYROLL_VALIDATION_REQUIRED");
  } finally {
    prisma.$transaction = originalTransaction;
    if (originalThreshold === undefined) {
      delete process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT;
    } else {
      process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT = originalThreshold;
    }
  }
});

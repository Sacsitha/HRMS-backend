const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");

const app = require("../src/app");
const prisma = require("../src/config/prisma");
const {
  calculatePayroll,
  calculateLegacyPayroll,
  calculateProratedSalary,
  toCents,
} = require("../src/utils/payrollCalculator");
const { createPayrollAuthorizer } = require("../src/middleware/payrollAuthorization");
const { getPayrollPolicyFingerprint } = require("../src/config/payrollPolicy");
const {
  createSalary,
  updateSalary,
  deleteSalary,
} = require("../src/controllers/salary.controller");
const {
  createPayroll,
  updatePayrollStatus,
} = require("../src/controllers/payroll.controller");
const {
  createPayslip,
  getPayslips,
  getPayslipById,
} = require("../src/controllers/payslip.controller");

const ORIGINAL_POLICY = process.env.PAYROLL_POLICY_JSON;
const prismaOriginals = new Map();

test.beforeEach(() => {
  delete process.env.PAYROLL_POLICY_JSON;
});

test.afterEach(() => {
  for (const [key, descriptor] of prismaOriginals) {
    if (descriptor) Object.defineProperty(prisma, key, descriptor);
    else delete prisma[key];
  }
  prismaOriginals.clear();
  if (ORIGINAL_POLICY === undefined) delete process.env.PAYROLL_POLICY_JSON;
  else process.env.PAYROLL_POLICY_JSON = ORIGINAL_POLICY;
});

const stubPrisma = (stubs) => {
  for (const [key, value] of Object.entries(stubs)) {
    if (!prismaOriginals.has(key)) {
      prismaOriginals.set(key, Object.getOwnPropertyDescriptor(prisma, key));
    }
    Object.defineProperty(prisma, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value,
    });
  }
};

const testPolicy = () => ({
  policyId: "test-policy",
  version: "test-1",
  status: "approved",
  approvedBy: "test-policy-approver",
  approvedAt: "2025-01-01T00:00:00.000Z",
  proration: { basis: "calendarDays" },
  contributions: [
    { name: "epf", rateBasisPoints: 1000, basis: "basicSalary", treatment: "deduction" },
    { name: "tax", rateBasisPoints: 500, basis: "grossSalary", treatment: "deduction" },
  ],
});

const useApprovedPolicy = () => {
  const policy = testPolicy();
  process.env.PAYROLL_POLICY_JSON = JSON.stringify(policy);
  return policy;
};

const runHandler = async (handler, overrides = {}) => {
  const result = { statusCode: 200, body: undefined, headers: {} };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
    setHeader(name, value) {
      result.headers[name] = value;
      return this;
    },
    destroy(error) {
      result.error = error;
    },
  };
  let nextError;
  await handler({
    body: {},
    params: {},
    query: {},
    user: undefined,
    ...overrides,
  }, res, (error) => {
    nextError = error;
  });
  return { ...result, error: nextError };
};

const salaryRecord = (salaryId, effectiveDate, basicSalary, allowances = "0.00", deductions = "0.00") => ({
  salaryId,
  effectiveDate,
  basicSalary,
  allowances,
  deductions,
});

const payrollAuditMetadata = (policy) => ({
  note: JSON.stringify({
    type: "PayrollCalculation",
    policy: {
      id: policy.policyId,
      version: policy.version,
      fingerprint: getPayrollPolicyFingerprint(policy),
      approvedBy: policy.approvedBy,
      approvedAt: policy.approvedAt,
    },
    proration: { basis: policy.proration.basis, payableDays: 31, segments: [] },
  }),
});

test("calculator uses exact decimal arithmetic and explicit approved test rates", () => {
  const policy = {
    ...testPolicy(),
    contributions: [
      { name: "epf", rateBasisPoints: 1000, basis: "basicSalary", treatment: "deduction" },
      { name: "etf", rateBasisPoints: 500, basis: "basicSalary", treatment: "employer" },
      { name: "tax", rateBasisPoints: 500, basis: "grossSalary", treatment: "deduction" },
    ],
  };

  const result = calculatePayroll({
    basicSalary: "100.05",
    allowances: "10.00",
    bonus: "0.50",
    otherDeductions: "1.25",
    policy,
  });

  assert.deepEqual(result, {
    basicSalary: "100.05",
    allowances: "10.00",
    bonus: "0.50",
    grossSalary: "110.55",
    epf: "10.01",
    etf: "5.00",
    tax: "5.53",
    otherDeductions: "1.25",
    totalDeductions: "16.79",
    netSalary: "93.76",
    employerContributions: "5.00",
  });
});

test("calculator keeps legacy rates available only through the explicitly unverified helper", () => {
  const result = calculateLegacyPayroll({
    basicSalary: "100.00",
    allowances: "0.00",
  });
  assert.equal(result.epf, "8.00");
  assert.equal(result.tax, "2.00");
  assert.throws(() => calculatePayroll({
    basicSalary: "100.00",
    policy: { ...testPolicy(), status: "unverified" },
  }), /approved, versioned payroll policy/);
});

test("calculator rejects imprecise, negative, and out-of-range amounts", () => {
  assert.equal(toCents("9999999999.99"), 999999999999);
  assert.throws(() => toCents(1.005), /at most two decimal places/);
  assert.throws(() => toCents("-0.01"), /non-negative/);
  assert.throws(() => toCents("10000000000.00"), /supported monetary range/);
  assert.throws(() => calculatePayroll({ basicSalary: 10 }), /approved, versioned payroll policy/);
});

test("calculator formats negative net amounts exactly without inventing a payroll policy", () => {
  const policy = testPolicy();
  policy.contributions = policy.contributions.map((item) => ({ ...item, rateBasisPoints: 0 }));
  const result = calculatePayroll({
    basicSalary: "10.00",
    otherDeductions: "20.00",
    policy,
  });
  assert.equal(result.netSalary, "-10.00");
});

test("calendar-day proration handles a mid-month salary change and leap-year February", () => {
  const result = calculateProratedSalary({
    salaryRecords: [
      salaryRecord(1, "2024-01-01", "1000.00"),
      salaryRecord(2, "2024-02-15", "2000.00"),
      salaryRecord(3, "2024-03-01", "3000.00"),
    ],
    year: 2024,
    month: 2,
    proration: { basis: "calendarDays" },
  });

  assert.equal(result.payableDays, 29);
  assert.equal(result.basicSalary, "1517.24");
  assert.deepEqual(result.segments, [
    { salaryId: 1, effectiveDate: "2024-01-01", days: 14 },
    { salaryId: 2, effectiveDate: "2024-02-15", days: 15 },
  ]);
});

test("proration handles multiple changes and month boundaries", () => {
  const february = calculateProratedSalary({
    salaryRecords: [
      salaryRecord(1, "2024-01-01", "2900.00"),
      salaryRecord(2, "2024-02-11", "3000.00"),
      salaryRecord(3, "2024-02-21", "3100.00"),
      salaryRecord(4, "2024-03-01", "4000.00"),
    ],
    year: 2024,
    month: 2,
    proration: { basis: "calendarDays" },
  });
  const march = calculateProratedSalary({
    salaryRecords: [
      salaryRecord(1, "2024-02-21", "3100.00"),
      salaryRecord(4, "2024-03-01", "4000.00"),
      salaryRecord(5, "2024-04-01", "5000.00"),
    ],
    year: 2024,
    month: 3,
    proration: { basis: "calendarDays" },
  });

  assert.equal(february.basicSalary, "2996.55");
  assert.equal(february.segments.length, 3);
  assert.equal(march.basicSalary, "4000.00");
  assert.equal(march.segments.length, 1);
});

test("working-day proration requires and honors explicit weekdays and holidays", () => {
  const result = calculateProratedSalary({
    salaryRecords: [
      salaryRecord(1, "2024-06-01", "1000.00"),
      salaryRecord(2, "2024-07-16", "2000.00"),
    ],
    year: 2024,
    month: 7,
    proration: {
      basis: "workingDays",
      workingWeekdays: [1, 2, 3, 4, 5],
      holidays: ["2024-07-04"],
    },
  });

  assert.equal(result.payableDays, 22);
  assert.equal(result.basicSalary, "1545.45");
  assert.throws(() => calculateProratedSalary({
    salaryRecords: [salaryRecord(1, "2024-06-01", "1000.00")],
    year: 2024,
    month: 7,
    proration: { basis: "workingDays" },
  }), /workingWeekdays/);
});

test("proration rejects duplicate effective dates, missing starting salary, and invalid dates", () => {
  const base = {
    year: 2024,
    month: 1,
    proration: { basis: "calendarDays" },
  };
  assert.throws(() => calculateProratedSalary({
    ...base,
    salaryRecords: [
      salaryRecord(1, "2024-01-01", "1000.00"),
      salaryRecord(2, "2024-01-01", "1100.00"),
    ],
  }), /Only one salary record/);
  assert.throws(() => calculateProratedSalary({
    ...base,
    salaryRecords: [salaryRecord(1, "2024-01-02", "1000.00")],
  }), /No salary record is effective/);
  assert.throws(() => calculateProratedSalary({
    ...base,
    salaryRecords: [salaryRecord(1, "2024-02-30", "1000.00")],
  }), /real calendar date/);
});

test("payroll authorization fails closed and rejects roles without permission", () => {
  const authorize = createPayrollAuthorizer({ "payroll:read": ["HR Manager"] });
  const invoke = (user) => {
    let error;
    authorize("payroll:read")({ user }, {}, (nextError) => { error = nextError; });
    return error;
  };

  assert.equal(invoke(undefined).statusCode, 401);
  assert.equal(invoke({ employeeId: 10, roles: ["Employee"] }).statusCode, 403);
  assert.equal(invoke({ employeeId: 10, roles: ["HR Manager"] }), undefined);
  assert.equal(invoke({ employeeId: 10, roles: "HR Manager" }).statusCode, 401);
  assert.equal(invoke({ employeeId: 0, roles: ["HR Manager"] }).statusCode, 401);
  assert.equal(createPayrollAuthorizer()("payroll:read")({
    user: { employeeId: 10, roles: ["System Admin", "HR Manager"] },
  }, {}, (error) => error).statusCode, 403);
});

test("all production Payroll route groups fail closed without a server-populated identity", async () => {
  const server = http.createServer(app);
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const cases = [
      ["GET", "/api/v1/salaries"],
      ["GET", "/api/v1/salaries/1"],
      ["POST", "/api/v1/salaries"],
      ["PATCH", "/api/v1/salaries/1"],
      ["DELETE", "/api/v1/salaries/1"],
      ["GET", "/api/v1/payrolls"],
      ["GET", "/api/v1/payrolls/history?employeeId=1"],
      ["GET", "/api/v1/payrolls/1"],
      ["POST", "/api/v1/payrolls"],
      ["PATCH", "/api/v1/payrolls/1/status"],
      ["GET", "/api/v1/payrolls/1/audit-logs"],
      ["GET", "/api/v1/payslips"],
      ["GET", "/api/v1/payslips/1"],
      ["POST", "/api/v1/payslips"],
      ["GET", "/api/v1/payslips/1/download"],
    ];
    for (const [method, path] of cases) {
      const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Employee-Id": "10",
          "X-Roles": "HR Manager",
        },
        body: method === "GET" ? undefined : JSON.stringify({
          employeeId: 1,
          basicSalary: 1000,
          effectiveDate: "2024-01-01",
          performedBy: 10,
        }),
      });
      assert.equal(response.status, 401, `${method} ${path} should require server authentication`);
      assert.equal((await response.json()).error.code, "AUTHENTICATION_REQUIRED");
    }
  } finally {
    console.error = originalConsoleError;
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()));
  }
});

test("salary history mutations fail closed when no durable salary audit model exists", async () => {
  let mutationCalls = 0;
  stubPrisma({
    employee: { findUnique: async () => ({ employeeId: 1 }) },
    salaryDetail: {
      findUnique: async () => ({ salaryId: 1, employeeId: 1 }),
      create: async () => { mutationCalls += 1; },
      update: async () => { mutationCalls += 1; },
      delete: async () => { mutationCalls += 1; },
    },
  });
  const validSalary = {
    employeeId: 1,
    basicSalary: "1000.00",
    effectiveDate: "2024-01-01",
  };

  const created = await runHandler(createSalary, { body: validSalary });
  const updated = await runHandler(updateSalary, { params: { id: "1" }, body: { basicSalary: "1200.00" } });
  const deleted = await runHandler(deleteSalary, { params: { id: "1" } });
  const spoofed = await runHandler(createSalary, {
    body: { ...validSalary, performedBy: 1 },
  });

  assert.equal(created.error.code, "SALARY_AUDIT_UNAVAILABLE");
  assert.equal(updated.error.code, "SALARY_AUDIT_UNAVAILABLE");
  assert.equal(deleted.error.code, "SALARY_HISTORY_IMMUTABLE");
  assert.equal(spoofed.error.code, "VALIDATION_ERROR");
  assert.equal(mutationCalls, 0);
});

test("payroll calculation is blocked when no approved policy is configured", async () => {
  let transactions = 0;
  stubPrisma({
    $transaction: async () => { transactions += 1; },
  });
  const result = await runHandler(createPayroll, {
    user: { employeeId: 1, roles: ["HR Manager"] },
    body: { employeeId: 1, payMonth: 1, payYear: 2024 },
  });

  assert.equal(result.error.statusCode, 503);
  assert.equal(result.error.code, "PAYROLL_POLICY_REQUIRED");
  assert.equal(transactions, 0);
});

test("payroll creation records the configured policy and trusted actor transactionally", async () => {
  const policy = useApprovedPolicy();
  const audits = [];
  let createdPayroll;
  const tx = {
    employee: { findUnique: async () => ({ employeeId: 7 }) },
    salaryDetail: {
      findMany: async () => [salaryRecord(2, new Date("2024-01-01T00:00:00.000Z"), "3100.00")],
    },
    payroll: {
      create: async ({ data }) => {
        createdPayroll = { payrollId: 11, status: "Pending", ...data };
        return createdPayroll;
      },
    },
    payrollAuditLog: {
      create: async ({ data }) => { audits.push(data); },
    },
  };
  stubPrisma({ $transaction: (callback) => callback(tx) });

  const result = await runHandler(createPayroll, {
    user: { employeeId: 42, roles: ["HR Manager"] },
    body: { employeeId: 7, payMonth: 1, payYear: 2024 },
  });

  assert.equal(result.statusCode, 201);
  assert.equal(result.body.data.payrollId, 11);
  assert.equal(createdPayroll.status, "Pending");
  assert.equal(audits.length, 1);
  assert.equal(audits[0].performedBy, 42);
  assert.notEqual(audits[0].performedBy, 7);
  assert.deepEqual(JSON.parse(audits[0].note).policy, {
    id: policy.policyId,
    version: policy.version,
    fingerprint: getPayrollPolicyFingerprint(policy),
    approvedBy: policy.approvedBy,
    approvedAt: policy.approvedAt,
  });
});

test("non-zero ETF is blocked because the current database schema cannot retain it", async () => {
  const policy = testPolicy();
  policy.contributions.push({
    name: "etf",
    rateBasisPoints: 500,
    basis: "basicSalary",
    treatment: "employer",
  });
  process.env.PAYROLL_POLICY_JSON = JSON.stringify(policy);
  let payrollCreateCalls = 0;
  const tx = {
    employee: { findUnique: async () => ({ employeeId: 7 }) },
    salaryDetail: {
      findMany: async () => [
        salaryRecord(2, new Date("2024-01-01T00:00:00.000Z"), "3100.00"),
      ],
    },
    payroll: { create: async () => { payrollCreateCalls += 1; } },
    payrollAuditLog: { create: async () => {} },
  };
  stubPrisma({ $transaction: (callback) => callback(tx) });

  const result = await runHandler(createPayroll, {
    user: { employeeId: 42, roles: ["HR Manager"] },
    body: { employeeId: 7, payMonth: 1, payYear: 2024 },
  });
  assert.equal(result.error.code, "PAYROLL_SCHEMA_INCOMPATIBLE");
  assert.equal(payrollCreateCalls, 0);
});

test("concurrent duplicate payroll requests map the database unique constraint to conflict", async () => {
  useApprovedPolicy();
  const created = new Set();
  let nextId = 1;
  const tx = {
    employee: { findUnique: async () => ({ employeeId: 7 }) },
    salaryDetail: {
      findMany: async () => [salaryRecord(2, new Date("2024-01-01T00:00:00.000Z"), "3100.00")],
    },
    payroll: {
      create: async ({ data }) => {
        const key = `${data.employeeId}:${data.payMonth}:${data.payYear}`;
        if (created.has(key)) throw Object.assign(new Error("unique"), { code: "P2002" });
        created.add(key);
        return { payrollId: nextId++, status: "Pending", ...data };
      },
    },
    payrollAuditLog: { create: async () => {} },
  };
  stubPrisma({ $transaction: (callback) => callback(tx) });
  const request = () => runHandler(createPayroll, {
    user: { employeeId: 42, roles: ["HR Manager"] },
    body: { employeeId: 7, payMonth: 1, payYear: 2024 },
  });

  const results = await Promise.all([request(), request()]);
  assert.equal(results.filter((item) => item.statusCode === 201).length, 1);
  assert.equal(results.filter((item) => item.error?.code === "PAYROLL_ALREADY_EXISTS").length, 1);
});

test("payroll status cannot be finalized without approved policy metadata", async () => {
  useApprovedPolicy();
  let updateCalls = 0;
  const tx = {
    payroll: {
      findUnique: async () => ({ payrollId: 1, status: "Pending" }),
      updateMany: async () => { updateCalls += 1; return { count: 1 }; },
    },
    payrollAuditLog: { findFirst: async () => ({ note: "Payroll calculated" }) },
  };
  stubPrisma({ $transaction: (callback) => callback(tx) });

  const result = await runHandler(updatePayrollStatus, {
    params: { id: "1" },
    user: { employeeId: 42, roles: ["HR Manager"] },
    body: { status: "Paid" },
  });
  assert.equal(result.error.code, "PAYROLL_POLICY_MISMATCH");
  assert.equal(updateCalls, 0);
});

test("policy changes under a reused version cannot finalize an old calculation", async () => {
  const calculatedPolicy = useApprovedPolicy();
  const audit = {
    ...payrollAuditMetadata(calculatedPolicy),
    action: "Created",
    createdAt: new Date(),
    auditId: 1,
  };
  const changedPolicy = testPolicy();
  changedPolicy.contributions[0].rateBasisPoints += 100;
  process.env.PAYROLL_POLICY_JSON = JSON.stringify(changedPolicy);
  let updateCalls = 0;
  const tx = {
    payroll: {
      findUnique: async () => ({ payrollId: 1, status: "Pending" }),
      updateMany: async () => { updateCalls += 1; return { count: 1 }; },
    },
    payrollAuditLog: { findFirst: async () => audit },
  };
  stubPrisma({ $transaction: (callback) => callback(tx) });

  const result = await runHandler(updatePayrollStatus, {
    params: { id: "1" },
    user: { employeeId: 42, roles: ["HR Manager"] },
    body: { status: "Paid" },
  });
  assert.equal(result.error.code, "PAYROLL_POLICY_MISMATCH");
  assert.equal(updateCalls, 0);
});

test("concurrent payroll status transitions allow only one finalization", async () => {
  const policy = useApprovedPolicy();
  let status = "Pending";
  const audit = { ...payrollAuditMetadata(policy), action: "Created", createdAt: new Date(), auditId: 1 };
  const logs = [];
  const tx = {
    payroll: {
      findUnique: async () => ({ payrollId: 1, status }),
      updateMany: async ({ where, data }) => {
        if (status !== where.status) return { count: 0 };
        status = data.status;
        return { count: 1 };
      },
    },
    payrollAuditLog: {
      findFirst: async () => audit,
      create: async ({ data }) => { logs.push(data); },
    },
  };
  stubPrisma({ $transaction: (callback) => callback(tx) });
  const request = () => runHandler(updatePayrollStatus, {
    params: { id: "1" },
    user: { employeeId: 42, roles: ["HR Manager"] },
    body: { status: "Paid" },
  });

  const results = await Promise.all([request(), request()]);
  assert.equal(status, "Paid");
  assert.equal(results.filter((item) => !item.error).length, 1);
  assert.equal(results.filter((item) => item.error?.code === "INVALID_STATUS_TRANSITION").length, 1);
  assert.equal(logs.length, 1);
});

test("payroll status rejects invalid transitions and client-supplied audit actors", async () => {
  const result = await runHandler(updatePayrollStatus, {
    params: { id: "1" },
    body: { status: "Paid", performedBy: 999 },
  });
  assert.equal(result.error.code, "VALIDATION_ERROR");
  const spoofedPayrollCreator = await runHandler(createPayroll, {
    body: {
      employeeId: 1,
      payMonth: 1,
      payYear: 2024,
      performedBy: 999,
    },
  });
  assert.equal(spoofedPayrollCreator.error.code, "VALIDATION_ERROR");
});

test("payslip creation rejects pending or non-policy payrolls", async () => {
  useApprovedPolicy();
  let createCalls = 0;
  const tx = {
    payroll: { findUnique: async () => ({ payrollId: 4, status: "Pending" }) },
    payrollAuditLog: { findFirst: async () => null },
    payslip: { create: async () => { createCalls += 1; } },
  };
  stubPrisma({ $transaction: (callback) => callback(tx) });

  const result = await runHandler(createPayslip, { body: { payrollId: 4 } });
  assert.equal(result.error.code, "PAYSLIP_REQUIRES_APPROVED_PAYROLL");
  assert.equal(createCalls, 0);
});

test("payslip generation uses only paid policy-approved payrolls and handles duplicates", async () => {
  const policy = useApprovedPolicy();
  let created;
  const payroll = {
    payrollId: 4,
    employeeId: 8,
    payMonth: 1,
    payYear: 2024,
    status: "Paid",
  };
  const tx = {
    payroll: { findUnique: async () => payroll },
    payrollAuditLog: {
      findFirst: async () => ({
        note: payrollAuditMetadata(policy).note,
        action: "Created",
        auditId: 1,
        createdAt: new Date(),
      }),
    },
    payslip: {
      create: async ({ data }) => {
        if (created) throw Object.assign(new Error("unique"), { code: "P2002" });
        created = { payslipId: 9, ...data, payroll };
        return created;
      },
    },
  };
  stubPrisma({ $transaction: (callback) => callback(tx) });
  const request = () => runHandler(createPayslip, {
    user: { employeeId: 42, roles: ["HR Manager"] },
    body: { payrollId: 4 },
  });

  const first = await request();
  const duplicate = await request();
  assert.equal(first.statusCode, 201);
  assert.equal(first.body.data.payroll.status, "Paid");
  assert.equal(duplicate.error.code, "PAYSLIP_ALREADY_EXISTS");
});

test("employee payslip queries are restricted to the authenticated employee and paid records", async () => {
  let query;
  let payslipEmployeeId = 2;
  let auditNote = payrollAuditMetadata(testPolicy()).note;
  stubPrisma({
    payslip: {
      findMany: async (args) => {
        query = args;
        return [{
          payslipId: 1,
          employeeId: payslipEmployeeId,
          payroll: { status: "Paid", auditLogs: [{ note: auditNote }] },
        }];
      },
      count: async () => 0,
      findUnique: async () => ({
        payslipId: 1,
        employeeId: payslipEmployeeId,
        payroll: { status: "Paid", auditLogs: [{ note: auditNote }] },
      }),
    },
  });
  const employee = { employeeId: 2, roles: ["Employee"] };

  const list = await runHandler(getPayslips, { user: employee });
  const crossEmployeeList = await runHandler(getPayslips, {
    user: employee,
    query: { employeeId: "99" },
  });
  const crossEmployeeRead = await runHandler(getPayslipById, {
    user: employee,
    params: { id: "1" },
  });
  payslipEmployeeId = 99;
  const anotherEmployeesPayslip = await runHandler(getPayslipById, {
    user: employee,
    params: { id: "1" },
  });

  assert.equal(list.statusCode, 200);
  assert.equal(query.where.employeeId, 2);
  assert.deepEqual(query.where.payroll, {
    status: "Paid",
    auditLogs: {
      some: {
        action: "Created",
        note: { contains: '"fingerprint":"' },
      },
    },
  });
  assert.equal(list.body.data.items.length, 1);
  assert.equal("auditLogs" in list.body.data.items[0].payroll, false);
  assert.equal(crossEmployeeList.error.code, "PAYSLIP_NOT_FOUND");
  assert.equal(crossEmployeeRead.statusCode, 200);
  assert.equal(anotherEmployeesPayslip.error.code, "PAYSLIP_NOT_FOUND");
  auditNote = "Payroll calculated";
  const legacyPayslip = await runHandler(getPayslipById, {
    user: employee,
    params: { id: "1" },
  });
  assert.equal(legacyPayslip.error.code, "PAYSLIP_NOT_FOUND");
});

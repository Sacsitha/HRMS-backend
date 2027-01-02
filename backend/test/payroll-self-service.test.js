const test = require("node:test");
const assert = require("node:assert/strict");
const { Prisma } = require("@prisma/client");
const { inflateSync } = require("node:zlib");
const prisma = require("../src/config/prisma");
const {
  getMyPayslip,
  downloadMyPayslip,
} = require("../src/controllers/payrollSelfService.controller");

const createRecord = (month, recordId = 1) => ({
  payrollRecordId: recordId,
  employeeId: 7,
  payrollMonth: new Date(`${month}-01T00:00:00.000Z`),
  basic: new Prisma.Decimal("85000.00"),
  allowances: new Prisma.Decimal("0.00"),
  deductions: new Prisma.Decimal("8500.00"),
  netPay: new Prisma.Decimal("76500.00"),
  transportAllowance: new Prisma.Decimal("0.00"),
  bonus: new Prisma.Decimal("0.00"),
  grossEarnings: new Prisma.Decimal("85000.00"),
  epfDeduction: new Prisma.Decimal("6800.00"),
  taxDeduction: new Prisma.Decimal("1700.00"),
  otherDeductions: new Prisma.Decimal("0.00"),
  status: "Approved",
  isSample: false,
});

const getPdfText = (pdf) => [...pdf.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
  .map((match) => {
    const stream = Buffer.from(match[1], "latin1");
    let content;
    try {
      content = inflateSync(stream).toString("latin1");
    } catch {
      content = stream.toString("latin1");
    }
    return content.replace(/\[([^\]]*)\]\s*TJ/g, (_, tokens) => [...tokens.matchAll(/<([0-9a-f]+)>/gi)]
      .map(([, hex]) => Buffer.from(hex, "hex").toString("latin1"))
      .join(""));
  })
  .join("\n");

const invoke = async (handler, req) => {
  const result = { statusCode: 200, body: undefined, headers: {}, error: undefined };
  const res = {
    status(statusCode) {
      result.statusCode = statusCode;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
    set(headers) {
      result.headers = headers;
      return this;
    },
    send(body) {
      result.body = body;
      return this;
    },
  };
  await handler(req, res, (error) => { result.error = error; });
  return result;
};

test("My Payslip uses the session employee and returns only approved stored totals", async () => {
  const originalEmployeeLookup = prisma.employee.findUnique;
  const originalFindMany = prisma.payrollRecord.findMany;
  let employeeQuery;
  let payrollQuery;
  const records = [
    createRecord("2026-10", 2),
    createRecord("2026-09", 1),
  ];
  prisma.employee.findUnique = async (query) => {
    employeeQuery = query;
    return { employeeId: 7 };
  };
  prisma.payrollRecord.findMany = async (query) => {
    payrollQuery = query;
    return records;
  };
  try {
    const result = await invoke(getMyPayslip, {
      auth: { userId: 42 },
      query: {},
    });
    assert.equal(result.error, undefined);
    assert.equal(employeeQuery.where.userId, 42);
    assert.deepEqual(payrollQuery.where, { employeeId: 7, status: "Approved" });
    assert.equal(result.body.data.month, "2026-10");
    assert.deepEqual(result.body.data.availableMonths, ["2026-10", "2026-09"]);
    assert.equal(result.body.data.history.length, 2);
    assert.equal(result.body.data.payslip.status, "Approved");
    assert.equal(result.body.data.payslip.grossEarnings, "85000");
    assert.equal(result.body.data.payslip.totalDeductions, "8500");
    assert.equal(result.body.data.payslip.epfDeduction, "6800");
    assert.equal(result.body.data.payslip.taxDeduction, "1700");
    assert.equal(result.body.data.payslip.netPay, "76500");
    assert.equal(
      Number(result.body.data.payslip.transportAllowance)
        + Number(result.body.data.payslip.bonus),
      Number(result.body.data.payslip.allowances),
    );
    assert.equal(
      Number(result.body.data.payslip.basic) + Number(result.body.data.payslip.allowances),
      Number(result.body.data.payslip.grossEarnings),
    );
    assert.equal(
      Number(result.body.data.payslip.epfDeduction)
        + Number(result.body.data.payslip.taxDeduction)
        + Number(result.body.data.payslip.otherDeductions),
      Number(result.body.data.payslip.totalDeductions),
    );
    assert.equal(
      Number(result.body.data.payslip.grossEarnings)
        - Number(result.body.data.payslip.totalDeductions),
      Number(result.body.data.payslip.netPay),
    );
  } finally {
    prisma.employee.findUnique = originalEmployeeLookup;
    prisma.payrollRecord.findMany = originalFindMany;
  }
});

test("My Payslip rejects client-supplied employee IDs", async () => {
  const originalEmployeeLookup = prisma.employee.findUnique;
  let employeeLookupCalled = false;
  prisma.employee.findUnique = async () => {
    employeeLookupCalled = true;
    return { employeeId: 7 };
  };
  try {
    const result = await invoke(getMyPayslip, {
      auth: { userId: 42 },
      query: { employeeId: "8", month: "2026-10" },
    });
    assert.equal(result.error.code, "VALIDATION_ERROR");
    assert.equal(employeeLookupCalled, false);
  } finally {
    prisma.employee.findUnique = originalEmployeeLookup;
  }
});

test("My Payslip returns the requested month from the session employee's history", async () => {
  const originalEmployeeLookup = prisma.employee.findUnique;
  const originalFindMany = prisma.payrollRecord.findMany;
  prisma.employee.findUnique = async () => ({ employeeId: 7 });
  prisma.payrollRecord.findMany = async () => [
    createRecord("2026-10", 2),
    createRecord("2026-09", 1),
  ];
  try {
    const result = await invoke(getMyPayslip, {
      auth: { userId: 42 },
      query: { month: "2026-09" },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.body.data.month, "2026-09");
    assert.equal(result.body.data.payslip.payrollMonth, "2026-09");
  } finally {
    prisma.employee.findUnique = originalEmployeeLookup;
    prisma.payrollRecord.findMany = originalFindMany;
  }
});

test("PDF download scopes its approved-record query to the session employee", async () => {
  const originalEmployeeLookup = prisma.employee.findUnique;
  const originalFindFirst = prisma.payrollRecord.findFirst;
  let employeeQuery;
  let payrollQuery;
  prisma.employee.findUnique = async (query) => {
    employeeQuery = query;
    return { employeeId: 7, fullName: "Fictional Test Employee" };
  };
  prisma.payrollRecord.findFirst = async (query) => {
    payrollQuery = query;
    return { ...createRecord("2026-10"), isSample: true };
  };
  try {
    const result = await invoke(downloadMyPayslip, {
      auth: { userId: 42 },
      query: { month: "2026-10" },
    });
    assert.equal(result.error, undefined);
    assert.deepEqual(employeeQuery, {
      where: { userId: 42 },
      select: { employeeId: true, fullName: true },
    });
    assert.deepEqual(payrollQuery.where, {
      employeeId: 7,
      status: "Approved",
      payrollMonth: {
        gte: new Date("2026-10-01T00:00:00.000Z"),
        lte: new Date("2026-10-31T00:00:00.000Z"),
      },
    });
    assert.equal(result.statusCode, 200);
    assert.equal(result.headers["Content-Type"], "application/pdf");
    assert.match(result.headers["Content-Disposition"], /payslip-2026-10\.pdf/);
    assert.equal(result.body.subarray(0, 4).toString(), "%PDF");
    const pdfText = getPdfText(result.body);
    assert.match(pdfText, /HRMS/);
    assert.match(pdfText, /Fictional Test Employee/);
    assert.match(pdfText, /Employee ID: 7/);
    assert.match(pdfText, /October 2026/);
    assert.match(pdfText, /Sample data/);
  } finally {
    prisma.employee.findUnique = originalEmployeeLookup;
    prisma.payrollRecord.findFirst = originalFindFirst;
  }
});

test("PDF download does not find another employee's or non-approved record", async () => {
  const originalEmployeeLookup = prisma.employee.findUnique;
  const originalFindFirst = prisma.payrollRecord.findFirst;
  let pdfSent = false;
  prisma.employee.findUnique = async () => ({ employeeId: 7 });
  prisma.payrollRecord.findFirst = async ({ where }) => {
    assert.equal(where.employeeId, 7);
    assert.equal(where.status, "Approved");
    return null;
  };
  try {
    const result = await invoke(downloadMyPayslip, {
      auth: { userId: 42 },
      query: { month: "2026-10" },
    });
    pdfSent = result.body !== undefined;
    assert.equal(result.error.code, "PAYROLL_PAYSLIP_NOT_FOUND");
    assert.equal(pdfSent, false);
  } finally {
    prisma.employee.findUnique = originalEmployeeLookup;
    prisma.payrollRecord.findFirst = originalFindFirst;
  }
});

test("PDF download rejects a client-supplied employee ID", async () => {
  const originalEmployeeLookup = prisma.employee.findUnique;
  let employeeLookupCalled = false;
  prisma.employee.findUnique = async () => {
    employeeLookupCalled = true;
    return { employeeId: 7 };
  };
  try {
    const result = await invoke(downloadMyPayslip, {
      auth: { userId: 42 },
      query: { month: "2026-10", employeeId: "8" },
    });
    assert.equal(result.error.code, "VALIDATION_ERROR");
    assert.equal(employeeLookupCalled, false);
  } finally {
    prisma.employee.findUnique = originalEmployeeLookup;
  }
});

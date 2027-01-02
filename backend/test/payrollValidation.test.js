const test = require("node:test");
const assert = require("node:assert/strict");
const { validatePayrollRecords } = require("../src/services/payrollValidation");
const {
  DEFAULT_LARGE_CHANGE_THRESHOLD_PERCENT,
  getLargeChangeThresholdPercent,
} = require("../src/config/payroll");

const record = ({
  payrollRecordId,
  employeeId,
  basic,
  allowances = "0.00",
  deductions,
  netPay,
  status = "Pending",
  validationFlags = [],
}) => ({
  payrollRecordId,
  employeeId,
  basic,
  allowances,
  deductions,
  netPay,
  status,
  validationFlags,
});

const codesFor = (results, payrollRecordId) =>
  results.find((result) => result.payrollRecordId === payrollRecordId)
    .flags.map(({ code }) => code);

test("the configured large-change threshold defaults to 20 percent and can be overridden", () => {
  const previous = process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT;
  try {
    delete process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT;
    assert.equal(DEFAULT_LARGE_CHANGE_THRESHOLD_PERCENT, 20);
    assert.equal(getLargeChangeThresholdPercent(), 20);
    process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT = "25";
    assert.equal(getLargeChangeThresholdPercent(), 25);
    process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT = "20.125";
    assert.equal(getLargeChangeThresholdPercent(), 20.125);
    process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT = "20.12345";
    assert.throws(getLargeChangeThresholdPercent, /four decimal places/);
    process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT = "invalid";
    assert.throws(getLargeChangeThresholdPercent, /non-negative number/);
  } finally {
    if (previous === undefined) delete process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT;
    else process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT = previous;
  }
});

test("payroll validation flags arithmetic and negative amounts without changing statuses", () => {
  const records = [
    record({
      payrollRecordId: 1,
      employeeId: 1,
      basic: "90000.00",
      deductions: "2000.00",
      netPay: "21000.00",
    }),
    record({
      payrollRecordId: 2,
      employeeId: 2,
      basic: "-100.00",
      allowances: "1000.00",
      deductions: "500.00",
      netPay: "400.00",
    }),
  ];

  const results = validatePayrollRecords(records, [
    record({
      payrollRecordId: 10,
      employeeId: 1,
      basic: "25000.00",
      deductions: "1000.00",
      netPay: "24000.00",
      status: "Approved",
    }),
  ], 20);

  assert.deepEqual(codesFor(results, 1), ["NET_PAY_MISMATCH"]);
  assert.deepEqual(codesFor(results, 2), ["NEGATIVE_AMOUNT"]);
  assert.deepEqual(records.map(({ status }) => status), ["Pending", "Pending"]);
  assert.match(results[0].flags[0].reason, /Rs\. 21,000\.00/);
});

test("monthly net-pay changes must exceed the configured 20 percent threshold", () => {
  const records = [
    record({
      payrollRecordId: 1,
      employeeId: 1,
      basic: "120.00",
      deductions: "0.00",
      netPay: "120.00",
    }),
    record({
      payrollRecordId: 2,
      employeeId: 2,
      basic: "121.00",
      deductions: "0.00",
      netPay: "121.00",
    }),
  ];
  const previousMonthRecords = [
    record({
      payrollRecordId: 11,
      employeeId: 1,
      basic: "100.00",
      deductions: "0.00",
      netPay: "100.00",
      status: "Approved",
    }),
    record({
      payrollRecordId: 12,
      employeeId: 2,
      basic: "100.00",
      deductions: "0.00",
      netPay: "100.00",
      status: "Approved",
    }),
  ];

  const results = validatePayrollRecords(records, previousMonthRecords, 20);

  assert.deepEqual(codesFor(results, 1), []);
  assert.deepEqual(codesFor(results, 2), ["LARGE_MONTHLY_NET_PAY_CHANGE"]);
});

test("duplicates count pending and approved rows but ignore rejected rows", () => {
  const records = [
    record({
      payrollRecordId: 1,
      employeeId: 1,
      basic: "100.00",
      deductions: "0.00",
      netPay: "100.00",
    }),
    record({
      payrollRecordId: 2,
      employeeId: 1,
      basic: "100.00",
      deductions: "0.00",
      netPay: "100.00",
      status: "Approved",
    }),
    record({
      payrollRecordId: 3,
      employeeId: 1,
      basic: "100.00",
      deductions: "0.00",
      netPay: "100.00",
      status: "Rejected",
      validationFlags: [{ code: "OLD", reason: "Retained decision history." }],
    }),
    record({
      payrollRecordId: 4,
      employeeId: 2,
      basic: "100.00",
      deductions: "0.00",
      netPay: "100.00",
    }),
    record({
      payrollRecordId: 5,
      employeeId: 2,
      basic: "100.00",
      deductions: "0.00",
      netPay: "100.00",
      status: "Rejected",
      validationFlags: [{ code: "OLD", reason: "Retained decision history." }],
    }),
  ];

  const results = validatePayrollRecords(records, [], 20);

  assert.ok(codesFor(results, 1).includes("DUPLICATE_EMPLOYEE_MONTH"));
  assert.ok(codesFor(results, 2).includes("DUPLICATE_EMPLOYEE_MONTH"));
  assert.deepEqual(codesFor(results, 3), ["OLD"]);
  assert.deepEqual(codesFor(results, 4), []);
  assert.deepEqual(codesFor(results, 5), ["OLD"]);
});

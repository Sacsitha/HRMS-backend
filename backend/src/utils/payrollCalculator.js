const MAX_MONEY_CENTS = 999999999999;
const MONEY_PATTERN = /^\d+(?:\.\d{1,2})?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const LEGACY_UNVERIFIED_POLICY = Object.freeze({
  policyId: "legacy-unverified",
  version: "legacy",
  status: "unverified",
  proration: { basis: "calendarDays" },
  contributions: [
    { name: "epf", rateBasisPoints: 800, basis: "basicSalary", treatment: "deduction" },
    { name: "tax", rateBasisPoints: 200, basis: "grossSalary", treatment: "deduction" },
  ],
});

const toCents = (value, label = "amount") => {
  const text = typeof value === "number" && Number.isFinite(value)
    ? value.toString()
    : typeof value === "string"
      ? value.trim()
      : value && typeof value.toString === "function"
        ? value.toString()
        : "";

  if (!MONEY_PATTERN.test(text)) {
    throw new RangeError(`${label} must be a non-negative amount with at most two decimal places`);
  }

  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > MAX_MONEY_CENTS) {
    throw new RangeError(`${label} exceeds the supported monetary range`);
  }
  return cents;
};

const fromCents = (value) => {
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
};

const roundDivide = (numerator, denominator) => {
  const top = BigInt(numerator);
  const bottom = BigInt(denominator);
  return Number((top + bottom / 2n) / bottom);
};

const roundRate = (amountCents, rateBasisPoints) => {
  const top = BigInt(amountCents) * BigInt(rateBasisPoints);
  return Number((top + 5000n) / 10000n);
};

const assertDate = (value, label) => {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw new RangeError(`${label} must use YYYY-MM-DD format`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError(`${label} must be a real calendar date`);
  }
  return date;
};

const dateKey = (date) => date.toISOString().slice(0, 10);

const listPeriodDates = (periodStart, periodEnd, proration) => {
  const basis = proration?.basis;
  if (basis !== "calendarDays" && basis !== "workingDays") {
    throw new RangeError("proration basis must be calendarDays or workingDays");
  }

  const dates = [];
  const weekdays = proration?.workingWeekdays;
  const holidays = proration?.holidays || [];
  if (basis === "workingDays" &&
    (!Array.isArray(weekdays) || weekdays.length === 0 ||
      weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))) {
    throw new RangeError("workingWeekdays must contain UTC weekday numbers from 0 to 6");
  }
  if (basis === "workingDays" &&
    (!Array.isArray(holidays) || holidays.some((day) => {
      try {
        assertDate(day, "holiday");
        return false;
      } catch {
        return true;
      }
    }))) {
    throw new RangeError("holidays must be an array of YYYY-MM-DD dates");
  }
  if (basis === "workingDays" && new Set(weekdays).size !== weekdays.length) {
    throw new RangeError("workingWeekdays must not contain duplicates");
  }
  for (let cursor = new Date(periodStart); cursor <= periodEnd; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    if (basis === "calendarDays") {
      dates.push(dateKey(cursor));
      continue;
    }

    if (weekdays.includes(cursor.getUTCDay()) && !holidays.includes(dateKey(cursor))) {
      dates.push(dateKey(cursor));
    }
  }
  if (dates.length === 0) throw new RangeError("The pay period has no payable days");
  return dates;
};

const calculateProratedSalary = ({ salaryRecords, year, month, proration }) => {
  if (!Number.isInteger(year) || year < 100 || year > 9999 ||
    !Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError("year and month must identify a valid pay period");
  }
  if (!Array.isArray(salaryRecords) || salaryRecords.length === 0) {
    throw new RangeError("At least one effective-dated salary record is required");
  }

  const periodStart = new Date(Date.UTC(year, month - 1, 1));
  const periodEnd = new Date(Date.UTC(year, month, 0));
  const records = salaryRecords.map((record) => ({
    ...record,
    effectiveDate: dateKey(assertDate(record.effectiveDate, "effectiveDate")),
    basicCents: toCents(record.basicSalary, "basicSalary"),
    allowanceCents: toCents(record.allowances ?? 0, "allowances"),
    deductionCents: toCents(record.deductions ?? 0, "deductions"),
  })).sort((left, right) => left.effectiveDate.localeCompare(right.effectiveDate));

  for (let index = 1; index < records.length; index += 1) {
    if (records[index - 1].effectiveDate === records[index].effectiveDate) {
      throw new RangeError("Only one salary record may be effective on a date");
    }
  }

  const payableDates = listPeriodDates(periodStart, periodEnd, proration);
  const firstPayableDate = payableDates[0];
  if (!records.some((record) => record.effectiveDate <= firstPayableDate)) {
    throw new RangeError("No salary record is effective at the start of the pay period");
  }

  const segments = [];
  for (const date of payableDates) {
    let applicable = null;
    for (const record of records) {
      if (record.effectiveDate > date) break;
      applicable = record;
    }
    const segment = segments[segments.length - 1];
    if (segment && segment.salaryId === applicable.salaryId &&
      segment.effectiveDate === applicable.effectiveDate) {
      segment.days += 1;
    } else {
      segments.push({ ...applicable, days: 1 });
    }
  }

  const prorate = (field) => roundDivide(
    segments.reduce(
      (total, segment) => total + BigInt(segment[field]) * BigInt(segment.days),
      0n
    ),
    payableDates.length
  );
  return {
    basicSalary: fromCents(prorate("basicCents")),
    allowances: fromCents(prorate("allowanceCents")),
    otherDeductions: fromCents(prorate("deductionCents")),
    payableDays: payableDates.length,
    segments: segments.map(({ salaryId, effectiveDate, days }) => ({ salaryId, effectiveDate, days })),
  };
};

const validatePolicy = (policy) => {
  if (!policy || policy.status !== "approved" ||
    typeof policy.policyId !== "string" || !policy.policyId.trim() ||
    typeof policy.version !== "string" || !policy.version.trim() ||
    typeof policy.approvedBy !== "string" || !policy.approvedBy.trim() ||
    !policy.approvedAt || !Array.isArray(policy.contributions)) {
    throw new RangeError("An approved, versioned payroll policy is required");
  }
  if (!Number.isFinite(Date.parse(policy.approvedAt))) {
    throw new RangeError("approvedAt must be a valid timestamp");
  }
  if (!policy.proration ||
    !["calendarDays", "workingDays"].includes(policy.proration.basis)) {
    throw new RangeError("Payroll policy must define an approved proration basis");
  }
  const names = new Set();
  for (const contribution of policy.contributions) {
    if (!contribution || !["epf", "etf", "tax"].includes(contribution.name) ||
      names.has(contribution.name) ||
      !Number.isInteger(contribution.rateBasisPoints) ||
      contribution.rateBasisPoints < 0 || contribution.rateBasisPoints > 10000 ||
      !["basicSalary", "grossSalary"].includes(contribution.basis) ||
      !["deduction", "employer"].includes(contribution.treatment)) {
      throw new RangeError("Payroll contributions require unique supported names, basis, rates, and treatment");
    }
    if (["epf", "tax"].includes(contribution.name) && contribution.treatment !== "deduction") {
      throw new RangeError(`${contribution.name} must be configured as an employee deduction`);
    }
    names.add(contribution.name);
  }
  if (!names.has("epf") || !names.has("tax")) {
    throw new RangeError("The approved policy must explicitly configure EPF and tax");
  }
  return policy;
};

const calculate = ({
  basicSalary,
  allowances = 0,
  bonus = 0,
  otherDeductions = 0,
  policy,
}, allowUnverified = false) => {
  if (allowUnverified && policy === LEGACY_UNVERIFIED_POLICY) {
    if (!Array.isArray(policy.contributions)) {
      throw new RangeError("Legacy payroll policy is invalid");
    }
  } else {
    validatePolicy(policy);
  }

  const basic = toCents(basicSalary, "basicSalary");
  const allowance = toCents(allowances, "allowances");
  const bonusCents = toCents(bonus, "bonus");
  const other = toCents(otherDeductions, "otherDeductions");
  const gross = basic + allowance + bonusCents;
  if (!Number.isSafeInteger(gross) || gross > MAX_MONEY_CENTS) {
    throw new RangeError("Calculated gross salary exceeds the supported monetary range");
  }
  const contributions = { epf: 0, etf: 0, tax: 0 };

  for (const item of policy.contributions) {
    const base = item.basis === "basicSalary" ? basic : gross;
    contributions[item.name] = roundRate(base, item.rateBasisPoints);
  }

  const employeeContributions = policy.contributions
    .filter((item) => item.treatment === "deduction")
    .reduce((sum, item) => sum + contributions[item.name], 0);
  const employerContributions = policy.contributions
    .filter((item) => item.treatment === "employer")
    .reduce((sum, item) => sum + contributions[item.name], 0);
  const totalDeductions = other + employeeContributions;
  const netSalary = gross - totalDeductions;
  if (!Number.isSafeInteger(totalDeductions) || gross > MAX_MONEY_CENTS ||
    totalDeductions > MAX_MONEY_CENTS || netSalary > MAX_MONEY_CENTS ||
    netSalary < -MAX_MONEY_CENTS || employerContributions > MAX_MONEY_CENTS) {
    throw new RangeError("Calculated payroll exceeds the supported monetary range");
  }

  return {
    basicSalary: fromCents(basic),
    allowances: fromCents(allowance),
    bonus: fromCents(bonusCents),
    grossSalary: fromCents(gross),
    epf: fromCents(contributions.epf),
    etf: fromCents(contributions.etf),
    tax: fromCents(contributions.tax),
    otherDeductions: fromCents(other),
    totalDeductions: fromCents(totalDeductions),
    netSalary: fromCents(netSalary),
    employerContributions: fromCents(employerContributions),
  };
};

const calculatePayroll = (input) => calculate(input);

const calculateLegacyPayroll = (input) =>
  calculate({ ...input, policy: LEGACY_UNVERIFIED_POLICY }, true);

module.exports = {
  calculatePayroll,
  calculateLegacyPayroll,
  calculateProratedSalary,
  toCents,
  fromCents,
  LEGACY_UNVERIFIED_POLICY,
};

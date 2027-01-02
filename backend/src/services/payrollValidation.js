const { Prisma } = require("@prisma/client");

const money = (value) => new Prisma.Decimal(value);

const formatMoney = (value) => {
  const [whole, fraction] = money(value).toFixed(2).split(".");
  return `Rs. ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`;
};

const addFlag = (flags, code, reason) => {
  flags.push({ code, reason });
};

const validatePayrollRecords = (records, previousMonthRecords, thresholdPercent) => {
  const activeRecords = records.filter((record) => record.status !== "Rejected");
  const countsByEmployee = new Map();
  for (const record of activeRecords) {
    countsByEmployee.set(
      record.employeeId,
      (countsByEmployee.get(record.employeeId) ?? 0) + 1,
    );
  }

  const previousByEmployee = new Map();
  for (const record of previousMonthRecords) {
    const current = previousByEmployee.get(record.employeeId);
    if (!current || (record.status === "Approved" && current.status !== "Approved")) {
      previousByEmployee.set(record.employeeId, record);
    }
  }

  const threshold = money(thresholdPercent);
  return records.map((record) => {
    if (record.status === "Rejected") {
      if (!Array.isArray(record.validationFlags)) {
        throw new TypeError("Payroll validation flags are stored in an invalid format");
      }
      return { payrollRecordId: record.payrollRecordId, flags: record.validationFlags };
    }

    const flags = [];
    for (const [field, label] of [
      ["basic", "Basic"],
      ["allowances", "Allowances"],
      ["deductions", "Deductions"],
      ["netPay", "Net pay"],
    ]) {
      if (money(record[field]).lessThan(0)) {
        addFlag(flags, "NEGATIVE_AMOUNT", `${label} cannot be negative (${formatMoney(record[field])}).`);
      }
    }

    const expectedNetPay = money(record.basic).plus(record.allowances).minus(record.deductions);
    if (expectedNetPay.comparedTo(record.netPay) !== 0) {
      addFlag(
        flags,
        "NET_PAY_MISMATCH",
        `Net pay is ${formatMoney(record.netPay)}; basic + allowances - deductions is ${formatMoney(expectedNetPay)}.`,
      );
    }

    if ((countsByEmployee.get(record.employeeId) ?? 0) > 1) {
      addFlag(flags, "DUPLICATE_EMPLOYEE_MONTH", "More than one non-rejected payroll record exists for this employee and month.");
    }

    const previous = previousByEmployee.get(record.employeeId);
    if (previous) {
      const previousNetPay = money(previous.netPay);
      const currentNetPay = money(record.netPay);
      const difference = currentNetPay.minus(previousNetPay).abs();
      const percentChange = previousNetPay.isZero()
        ? (difference.isZero() ? money(0) : null)
        : difference.mul(100).div(previousNetPay.abs());
      if (percentChange === null || percentChange.greaterThan(threshold)) {
        const changeDescription = percentChange === null
          ? "changed from zero"
          : `changed by ${percentChange.toFixed(2)}%`;
        addFlag(
          flags,
          "LARGE_MONTHLY_NET_PAY_CHANGE",
          `Net pay ${changeDescription} from the previous month; the configured threshold is ${threshold.toFixed(2)}%.`,
        );
      }
    }

    return { payrollRecordId: record.payrollRecordId, flags };
  });
};

module.exports = { formatMoney, validatePayrollRecords };

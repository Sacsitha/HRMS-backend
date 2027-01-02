const { Prisma } = require("@prisma/client");
const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const { assertAllowedFields, parsePositiveInteger } = require("../utils/requestValidation");
const { getLargeChangeThresholdPercent } = require("../config/payroll");
const { validatePayrollRecords } = require("../services/payrollValidation");

const currentMonth = () => {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
};

const parseMonth = (value) => {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new AppError("month must use YYYY-MM format", 400, "INVALID_PAYROLL_MONTH");
  }
  return value;
};

const monthRange = (month) => {
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    gte: new Date(Date.UTC(year, monthNumber - 1, 1)),
    lte: new Date(Date.UTC(year, monthNumber, 0)),
  };
};

const previousMonth = (month) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const previous = new Date(Date.UTC(year, monthNumber - 2, 1));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}`;
};

const formatMonth = (date) => date.toISOString().slice(0, 7);
const normalizedFlags = (flags) => {
  if (
    !Array.isArray(flags)
    || flags.some((flag) =>
      !flag || typeof flag.code !== "string" || typeof flag.reason !== "string")
  ) {
    throw new TypeError("Payroll validation flags are stored in an invalid format");
  }
  return flags;
};

const serializeRecord = (record) => ({
  payrollRecordId: record.payrollRecordId,
  employeeId: record.employeeId,
  employeeName: record.employee.fullName || "Unnamed employee",
  payrollMonth: formatMonth(record.payrollMonth),
  basic: record.basic.toString(),
  allowances: record.allowances.toString(),
  deductions: record.deductions.toString(),
  netPay: record.netPay.toString(),
  status: record.status,
  validationFlags: normalizedFlags(record.validationFlags),
  validatedAt: record.validatedAt,
  validationThresholdPercent: record.validationThresholdPercent?.toString() ?? null,
  isSample: record.isSample,
});

const getLatestMonth = async () => {
  const latest = await prisma.payrollRecord.findFirst({
    orderBy: [{ payrollMonth: "desc" }, { payrollRecordId: "desc" }],
    select: { payrollMonth: true },
  });
  return latest ? formatMonth(latest.payrollMonth) : currentMonth();
};

const getPayrollData = async (month) => {
  const range = monthRange(month);
  const [records, availableMonthRows] = await Promise.all([
    prisma.payrollRecord.findMany({
      where: { payrollMonth: range },
      orderBy: [{ employee: { fullName: "asc" } }, { payrollRecordId: "asc" }],
      include: { employee: { select: { fullName: true } } },
    }),
    prisma.payrollRecord.findMany({
      distinct: ["payrollMonth"],
      orderBy: { payrollMonth: "desc" },
      select: { payrollMonth: true },
    }),
  ]);
  const processedRecords = records.filter(({ status }) => status !== "Rejected");
  const totalPayroll = processedRecords.reduce(
    (total, record) => total.plus(record.netPay),
    new Prisma.Decimal(0),
  );
  const processedEmployees = new Set(processedRecords.map(({ employeeId }) => employeeId));
  const flaggedCount = records.filter(
    (record) => record.status !== "Rejected" && normalizedFlags(record.validationFlags).length > 0,
  ).length;

  return {
    month,
    availableMonths: [...new Set([month, ...availableMonthRows.map(({ payrollMonth }) => formatMonth(payrollMonth))])]
      .sort((first, second) => second.localeCompare(first)),
    summary: {
      totalPayroll: totalPayroll.toFixed(2),
      employeesProcessed: processedEmployees.size,
      flaggedRecords: flaggedCount,
    },
    hasSampleData: records.some(({ isSample }) => isSample),
    items: records.map(serializeRecord),
  };
};

const getPayroll = async (req, res, next) => {
  try {
    assertAllowedFields(req.query, ["month"], "Payroll query");
    const month = req.query.month === undefined
      ? await getLatestMonth()
      : parseMonth(req.query.month);
    const data = await getPayrollData(month);
    res.json({
      success: true,
      message: "Payroll records retrieved successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
};

const validatePayroll = async (req, res, next) => {
  try {
    const body = req.body || {};
    assertAllowedFields(body, ["month"], "Payroll validation");
    const month = parseMonth(body.month);
    const thresholdPercent = getLargeChangeThresholdPercent();
    const currentRange = monthRange(month);
    const previousRange = monthRange(previousMonth(month));

    await prisma.$transaction(async (tx) => {
      const currentRecords = await tx.payrollRecord.findMany({
        where: { payrollMonth: currentRange },
        orderBy: [{ createdAt: "asc" }, { payrollRecordId: "asc" }],
      });
      const employeeIds = [...new Set(currentRecords.map(({ employeeId }) => employeeId))];
      const previousMonthRecords = employeeIds.length > 0
        ? await tx.payrollRecord.findMany({
          where: {
            employeeId: { in: employeeIds },
            payrollMonth: previousRange,
            status: { in: ["Pending", "Approved"] },
          },
          orderBy: [{ createdAt: "desc" }, { payrollRecordId: "desc" }],
        })
        : [];
      const results = validatePayrollRecords(
        currentRecords,
        previousMonthRecords,
        thresholdPercent,
      );
      const validatedAt = new Date();
      for (const result of results) {
        const record = currentRecords.find(
          ({ payrollRecordId }) => payrollRecordId === result.payrollRecordId,
        );
        if (record?.status === "Pending") {
          await tx.payrollRecord.update({
            where: { payrollRecordId: result.payrollRecordId },
            data: {
              validationFlags: result.flags,
              validatedAt,
              validationThresholdPercent: thresholdPercent,
            },
          });
        }
      }
    }, { isolationLevel: "Serializable" });

    const data = await getPayrollData(month);
    res.json({
      success: true,
      message: "Payroll validation completed; record statuses were not changed",
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getActorEmployeeId = async (req, tx) => {
  const user = await tx.user.findUnique({
    where: { userId: req.auth.userId },
    select: { employee: { select: { employeeId: true } } },
  });
  if (!user?.employee?.employeeId) {
    throw new AppError(
      "A linked employee identity is required for payroll decisions",
      403,
      "PAYROLL_EMPLOYEE_IDENTITY_REQUIRED",
    );
  }
  return user.employee.employeeId;
};

const decidePayroll = (action) => async (req, res, next) => {
  try {
    const body = req.body || {};
    const allowedFields = action === "Approve"
      ? ["confirmation", "note"]
      : ["reason"];
    assertAllowedFields(body, allowedFields, "Payroll decision");
    const payrollRecordId = parsePositiveInteger(req.params.id, "payroll record id");
    const result = await prisma.$transaction(async (tx) => {
      const record = await tx.payrollRecord.findUnique({
        where: { payrollRecordId },
      });
      if (!record) {
        throw new AppError("Payroll record not found", 404, "PAYROLL_RECORD_NOT_FOUND");
      }
      const actorEmployeeId = await getActorEmployeeId(req, tx);
      if (actorEmployeeId === record.employeeId) {
        throw new AppError(
          "You cannot approve or reject your own payroll",
          403,
          "PAYROLL_SELF_DECISION_FORBIDDEN",
        );
      }
      if (record.status !== "Pending") {
        throw new AppError(
          "Only pending payroll records can be decided",
          409,
          "PAYROLL_RECORD_NOT_PENDING",
        );
      }
      const currentThreshold = getLargeChangeThresholdPercent();
      if (
        !record.validatedAt
        || !Array.isArray(record.validationFlags)
        || record.validationThresholdPercent === null
        || record.validationThresholdPercent === undefined
        || new Prisma.Decimal(record.validationThresholdPercent).comparedTo(currentThreshold) !== 0
      ) {
        throw new AppError(
          "Validate this payroll month before approving or rejecting records",
          409,
          "PAYROLL_VALIDATION_REQUIRED",
        );
      }

      const note = typeof body.note === "string" ? body.note.trim() : "";
      if (body.note !== undefined && (typeof body.note !== "string" || body.note.length > 2000)) {
        throw new AppError("note must be a string of at most 2,000 characters", 422, "VALIDATION_ERROR");
      }
      let reason;
      if (action === "Approve") {
        if (
          record.validationFlags.length > 0
          && (body.confirmation !== true || note.length === 0)
        ) {
          throw new AppError(
            "Flagged payroll requires confirmation and an approval note",
            422,
            "PAYROLL_FLAGGED_APPROVAL_REQUIRES_NOTE",
          );
        }
        if (body.confirmation !== undefined && typeof body.confirmation !== "boolean") {
          throw new AppError("confirmation must be a boolean", 422, "VALIDATION_ERROR");
        }
        reason = record.validationFlags.length > 0
          ? "Approved despite validation flags after reviewer confirmation."
          : "Approved after configured payroll checks passed.";
      } else {
        if (typeof body.reason !== "string" || body.reason.trim().length === 0 || body.reason.length > 2000) {
          throw new AppError("A rejection reason of at most 2,000 characters is required", 422, "VALIDATION_ERROR");
        }
        reason = body.reason.trim();
      }

      const status = action === "Approve" ? "Approved" : "Rejected";
      const updated = await tx.payrollRecord.updateMany({
        where: { payrollRecordId, status: "Pending" },
        data: { status },
      });
      if (updated.count !== 1) {
        throw new AppError(
          "Payroll record changed before this decision could be saved",
          409,
          "PAYROLL_RECORD_NOT_PENDING",
        );
      }
      await tx.payrollDecisionAudit.create({
        data: {
          payrollRecordId,
          actorEmployeeId,
          action,
          reason,
          note: action === "Approve" ? (note || null) : null,
        },
      });
      return tx.payrollRecord.findUnique({
        where: { payrollRecordId },
        include: { employee: { select: { fullName: true } } },
      });
    }, { isolationLevel: "Serializable" });

    res.json({
      success: true,
      message: `Payroll record ${action === "Approve" ? "approved" : "rejected"} successfully`,
      data: serializeRecord(result),
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPayroll,
  validatePayroll,
  approvePayroll: decidePayroll("Approve"),
  rejectPayroll: decidePayroll("Reject"),
  parseMonth,
  monthRange,
};

const prisma = require("../config/prisma");
const {
  getApprovedPayrollPolicy,
  getPayrollPolicyFingerprint,
} = require("../config/payrollPolicy");
const AppError = require("../utils/AppError");
const { calculatePayroll } = require("../utils/payrollCalculator");
const { buildPayslipPdf } = require("../utils/payslipPdf");

const MANAGEMENT_ROLES = ["System Admin", "HR Manager"];

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AppError("Invalid payslip id", 400, "INVALID_ID");
  }
  return id;
};

const getPolicy = () => {
  const policy = getApprovedPayrollPolicy();
  if (!policy || policy.status !== "approved" || !policy.policyId || !policy.version ||
    !policy.approvedBy || !policy.approvedAt) {
    throw new AppError(
      "An approved payroll policy is required for finalized payslips",
      503,
      "PAYROLL_POLICY_REQUIRED"
    );
  }
  try {
    calculatePayroll({ basicSalary: "0.00", policy });
  } catch (error) {
    throw new AppError(
      `The configured payroll policy is invalid: ${error.message}`,
      503,
      "PAYROLL_POLICY_INVALID"
    );
  }
  return policy;
};

const isEmployeeSelfService = (req) =>
  req.user.roles.includes("Employee") &&
  !req.user.roles.some((role) => MANAGEMENT_ROLES.includes(role));

const hasApprovedPolicyMetadata = (payroll) =>
  payroll.auditLogs?.some((audit) => {
    try {
      const metadata = JSON.parse(audit.note);
      return metadata.type === "PayrollCalculation" &&
        typeof metadata.policy?.id === "string" &&
        typeof metadata.policy?.version === "string" &&
        /^[a-f0-9]{64}$/.test(metadata.policy?.fingerprint) &&
        typeof metadata.policy?.approvedBy === "string" &&
        typeof metadata.policy?.approvedAt === "string" &&
        Number.isFinite(Date.parse(metadata.policy.approvedAt));
    } catch {
      return false;
    }
  }) || false;

const withoutAuditMetadata = (payslip) => {
  const payroll = { ...payslip.payroll };
  delete payroll.auditLogs;
  return { ...payslip, payroll };
};

const verifyPolicyMetadata = async (tx, payrollId, policy) => {
  const created = await tx.payrollAuditLog.findFirst({
    where: { payrollId, action: "Created" },
    orderBy: [{ createdAt: "asc" }, { auditId: "asc" }],
  });
  if (!created) return false;
  try {
    const metadata = JSON.parse(created.note);
    return metadata.type === "PayrollCalculation" &&
      metadata.policy?.id === policy.policyId &&
      metadata.policy?.version === policy.version &&
      metadata.policy?.fingerprint === getPayrollPolicyFingerprint(policy);
  } catch {
    return false;
  }
};

const mapDatabaseError = (err, next) => {
  if (err.code === "P2002") {
    return next(new AppError("A payslip already exists for this payroll", 409, "PAYSLIP_ALREADY_EXISTS"));
  }
  if (err.code === "P2034") {
    return next(new AppError("A concurrent payslip operation conflicted; retry the request", 409, "CONCURRENT_PAYSLIP_CHANGE"));
  }
  if (err.code === "P2003") {
    return next(new AppError("Payroll not found", 404, "PAYROLL_NOT_FOUND"));
  }
  return next(err);
};

const createPayslip = async (req, res, next) => {
  try {
    const { payrollId } = req.body || {};
    if (!Number.isSafeInteger(payrollId) || payrollId <= 0 ||
      Object.keys(req.body || {}).some((key) => key !== "payrollId")) {
      throw new AppError("payrollId must be a positive integer", 422, "VALIDATION_ERROR");
    }
    const policy = getPolicy();
    const payslip = await prisma.$transaction(async (tx) => {
      const payroll = await tx.payroll.findUnique({ where: { payrollId } });
      if (!payroll) throw new AppError("Payroll not found", 404, "PAYROLL_NOT_FOUND");
      if (payroll.status !== "Paid" || !await verifyPolicyMetadata(tx, payrollId, policy)) {
        throw new AppError(
          "Payslips may only be generated for payroll finalized under the currently approved policy",
          409,
          "PAYSLIP_REQUIRES_APPROVED_PAYROLL"
        );
      }

      const payslipNumber =
        `PS-${payroll.payYear}${String(payroll.payMonth).padStart(2, "0")}-${String(payroll.employeeId).padStart(4, "0")}`;
      return tx.payslip.create({
        data: { payrollId, employeeId: payroll.employeeId, payslipNumber },
        include: { payroll: true },
      });
    }, { isolationLevel: "Serializable" });

    return res.status(201).json({
      success: true,
      message: "Payslip generated successfully",
      data: payslip,
    });
  } catch (err) {
    return mapDatabaseError(err, next);
  }
};

const getPaging = (query) => {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
    !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError("page or limit is invalid", 400, "INVALID_QUERY");
  }
  return { page, limit };
};

const getPayslips = async (req, res, next) => {
  try {
    const { page, limit } = getPaging(req.query);
    const where = {
      payroll: {
        status: "Paid",
        auditLogs: {
          some: {
            action: "Created",
            note: { contains: '"fingerprint":"' },
          },
        },
      },
    };
    if (req.query.employeeId !== undefined) {
      const employeeId = Number(req.query.employeeId);
      if (!Number.isSafeInteger(employeeId) || employeeId <= 0) {
        throw new AppError("employeeId must be a positive integer", 400, "INVALID_QUERY");
      }
      where.employeeId = employeeId;
    }
    if (isEmployeeSelfService(req)) {
      if (where.employeeId !== undefined && where.employeeId !== req.user.employeeId) {
        throw new AppError("Payslip not found", 404, "PAYSLIP_NOT_FOUND");
      }
      where.employeeId = req.user.employeeId;
    }

    const [items, total] = await Promise.all([
      prisma.payslip.findMany({
        where,
        include: {
          payroll: {
            include: {
              auditLogs: {
                where: { action: "Created" },
                select: { note: true },
              },
            },
          },
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { generatedAt: "desc" },
      }),
      prisma.payslip.count({ where }),
    ]);
    const verifiedItems = items
      .filter((item) => hasApprovedPolicyMetadata(item.payroll))
      .map(withoutAuditMetadata);
    return res.json({
      success: true,
      message: "Payslips retrieved successfully",
      data: { items: verifiedItems, page, limit, total },
    });
  } catch (err) {
    return next(err);
  }
};

const getPayslipForRequest = async (req, id) => {
  const payslip = await prisma.payslip.findUnique({
    where: { payslipId: id },
    include: {
      payroll: {
        include: {
          auditLogs: {
            where: { action: "Created" },
            select: { note: true },
          },
        },
      },
    },
  });
  if (!payslip) throw new AppError("Payslip not found", 404, "PAYSLIP_NOT_FOUND");
  if (payslip.payroll.status !== "Paid" || !hasApprovedPolicyMetadata(payslip.payroll) ||
    (isEmployeeSelfService(req) && payslip.employeeId !== req.user.employeeId)) {
    throw new AppError("Payslip not found", 404, "PAYSLIP_NOT_FOUND");
  }
  return payslip;
};

const getPayslipById = async (req, res, next) => {
  try {
    const payslip = await getPayslipForRequest(req, parseId(req.params.id));
    return res.json({
      success: true,
      message: "Payslip retrieved successfully",
      data: withoutAuditMetadata(payslip),
    });
  } catch (err) {
    return next(err);
  }
};

const downloadPayslip = async (req, res, next) => {
  try {
    const payslip = await getPayslipForRequest(req, parseId(req.params.id));
    if (payslip.payroll.status !== "Paid") {
      throw new AppError("Only finalized payslips may be downloaded", 404, "PAYSLIP_NOT_FOUND");
    }
    buildPayslipPdf(withoutAuditMetadata(payslip), res);
  } catch (err) {
    return next(err);
  }
};

module.exports = { createPayslip, getPayslips, getPayslipById, downloadPayslip };

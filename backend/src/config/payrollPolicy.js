const { createHash } = require("node:crypto");
const AppError = require("../utils/AppError");

const normalizePolicy = (value) => {
  if (Array.isArray(value)) return value.map(normalizePolicy);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, normalizePolicy(value[key])])
    );
  }
  return value;
};

const getApprovedPayrollPolicy = () => {
  const rawPolicy = process.env.PAYROLL_POLICY_JSON;
  if (!rawPolicy) return null;

  let policy;
  try {
    policy = JSON.parse(rawPolicy);
  } catch {
    throw new AppError("PAYROLL_POLICY_JSON is invalid", 503, "PAYROLL_POLICY_INVALID");
  }
  return policy;
};

const getPayrollPolicyFingerprint = (policy) =>
  createHash("sha256").update(JSON.stringify(normalizePolicy(policy))).digest("hex");

module.exports = { getApprovedPayrollPolicy, getPayrollPolicyFingerprint };

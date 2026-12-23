const AppError = require("../utils/AppError");

const isPositiveInteger = (value) =>
  Number.isInteger(value) && value > 0 && value <= 2_147_483_647;

const requirePerformanceAuthentication = (req, res, next) => {
  const principal = req.auth;
  if (
    !principal ||
    principal.verified !== true ||
    !isPositiveInteger(principal.userId)
  ) {
    return next(new AppError("Authentication required", 401, "UNAUTHENTICATED"));
  }

  req.performancePrincipal = principal;
  return next();
};

const requirePerformancePermission = (permission) => (req, res, next) => {
  const principal = req.performancePrincipal;
  if (!principal || !Array.isArray(principal.permissions) || !principal.permissions.includes(permission)) {
    return next(new AppError("Insufficient permission", 403, "FORBIDDEN"));
  }
  return next();
};

const assertEmployeeAccess = (req, employeeId, permission, options = {}) => {
  const principal = req.performancePrincipal;
  const { requireActor = false, hideResource = false } =
    typeof options === "boolean" ? { requireActor: options } : options;
  const denial = () =>
    new AppError(
      hideResource ? "Record not found" : "Insufficient permission",
      hideResource ? 404 : 403,
      hideResource ? "RECORD_NOT_FOUND" : "FORBIDDEN"
    );
  if (!principal || !isPositiveInteger(employeeId)) {
    throw denial();
  }
  if (!Array.isArray(principal.permissions) || !principal.permissions.includes(permission)) {
    throw denial();
  }
  if (!Array.isArray(principal.employeeIds) || !principal.employeeIds.includes(employeeId)) {
    throw denial();
  }
  if (requireActor && !isPositiveInteger(principal.employeeId)) {
    throw new AppError(
      "A verified employee identity is required for this operation",
      403,
      "EMPLOYEE_IDENTITY_REQUIRED"
    );
  }
  return principal;
};

const assertEvaluationEditor = (req, evaluation) => {
  const principal = req.performancePrincipal;
  const permissions = Array.isArray(principal.permissions) ? principal.permissions : [];
  if (
    principal.employeeId !== evaluation.evaluatedBy &&
    !permissions.includes("performance:evaluations:admin")
  ) {
    throw new AppError("Insufficient permission", 403, "FORBIDDEN");
  }
};

const assertFeedbackAuthor = (req, feedback) => {
  const principal = req.performancePrincipal;
  const permissions = Array.isArray(principal.permissions) ? principal.permissions : [];
  if (
    principal.employeeId !== feedback.givenBy &&
    !permissions.includes("performance:feedback:admin")
  ) {
    throw new AppError("Insufficient permission", 403, "FORBIDDEN");
  }
};

const requireEmployeeActor = async (req, database) => {
  const employeeId = req.performancePrincipal && req.performancePrincipal.employeeId;
  if (!isPositiveInteger(employeeId)) {
    throw new AppError(
      "A verified employee identity is required for this operation",
      403,
      "EMPLOYEE_IDENTITY_REQUIRED"
    );
  }
  const employee = await database.employee.findUnique({
    where: { employeeId },
    select: { employeeId: true },
  });
  if (!employee) {
    throw new AppError(
      "The authenticated user is not associated with an employee record",
      403,
      "EMPLOYEE_IDENTITY_REQUIRED"
    );
  }
  return employeeId;
};

module.exports = {
  requirePerformanceAuthentication,
  requirePerformancePermission,
  assertEmployeeAccess,
  assertEvaluationEditor,
  assertFeedbackAuthor,
  requireEmployeeActor,
};

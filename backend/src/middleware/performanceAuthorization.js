const AppError = require("../utils/AppError");
const models = require("../models");
const { ROLE_PERMISSIONS } = require("../config/rolePermissions");

const isPositiveInteger = (value) =>
  Number.isInteger(value) && value > 0 && value <= 2_147_483_647;

const globalPerformanceRoles = new Set(["HR Manager", "HR Officer"]);

// Resolve identity and scope from persisted user-role links; never trust client-supplied employee IDs.
const resolvePerformancePrincipal = async (req, res, next) => {
  if (!req.auth || !isPositiveInteger(req.auth.userId)) {
    return next(new AppError("Authentication required", 401, "UNAUTHENTICATED"));
  }

  try {
    const user = await models.user.findBy({
      where: { userId: req.auth.userId },
      select: {
        employee: { select: { employeeId: true, fullName: true } },
        roles: { select: { role: { select: { roleName: true } } } },
      },
    });
    if (!user) {
      return next(new AppError("Authentication required", 401, "UNAUTHENTICATED"));
    }

    const roleNames = user.roles.map(({ role }) => role.roleName);
    const permissions = [
      ...new Set(roleNames.flatMap((roleName) =>
        Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, roleName)
          ? ROLE_PERMISSIONS[roleName]
          : [],
      )),
    ];
    const hasGlobalPerformanceScope = roleNames.some((roleName) =>
      globalPerformanceRoles.has(roleName),
    );
    const employeeId = user.employee ? user.employee.employeeId : undefined;
    const directReports = employeeId && roleNames.includes("Department Manager")
      ? await models.employee.list({
        where: { managerId: employeeId, isActive: true },
        select: { employeeId: true },
      })
      : [];

    req.auth = {
      ...req.auth,
      verified: true,
      employeeId,
      employeeName: user.employee?.fullName ?? null,
      roles: roleNames,
      employeeIds: [
        ...(employeeId ? [employeeId] : []),
        ...directReports.map((employee) => employee.employeeId),
      ],
      allEmployees: hasGlobalPerformanceScope,
      permissions,
    };
    return next();
  } catch (error) {
    return next(error);
  }
};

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
  if (
    principal.allEmployees !== true
    && (!Array.isArray(principal.employeeIds) || !principal.employeeIds.includes(employeeId))
  ) {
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

const assertNotSelfReview = (req, employeeId) => {
  if (req.performancePrincipal.employeeId === employeeId) {
    throw new AppError("Employees cannot submit a review for themselves", 403, "SELF_REVIEW_FORBIDDEN");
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
  const employee = await database.employee.findBy({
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
  resolvePerformancePrincipal,
  requirePerformanceAuthentication,
  requirePerformancePermission,
  assertEmployeeAccess,
  assertEvaluationEditor,
  assertNotSelfReview,
  assertFeedbackAuthor,
  requireEmployeeActor,
};

const AppError = require("../utils/AppError");

const createPayrollAuthorizer = (permissionRoles = {}) => {
  const authorize = (permission) => (req, res, next) => {
    const principal = req.user;
    if (!principal || !Number.isInteger(principal.employeeId) ||
      principal.employeeId <= 0 || !Array.isArray(principal.roles) ||
      principal.roles.some((role) => typeof role !== "string")) {
      return next(new AppError("Verified payroll authentication is required", 401, "AUTHENTICATION_REQUIRED"));
    }

    const allowedRoles = permissionRoles[permission] || [];
    if (!principal.roles.some((role) => allowedRoles.includes(role))) {
      return next(new AppError("Payroll access is not authorized", 403, "FORBIDDEN"));
    }
    return next();
  };
  return authorize;
};

const authorizePayroll = createPayrollAuthorizer();

module.exports = { createPayrollAuthorizer, authorizePayroll };

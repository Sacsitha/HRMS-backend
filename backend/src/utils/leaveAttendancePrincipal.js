const { createError } = require('./leaveAttendanceErrors');
const { parsePositiveInteger } = require('./leaveAttendanceValidation');

const PRINCIPAL_ROLE = Object.freeze({
  EMPLOYEE: 'EMPLOYEE',
  MANAGER: 'MANAGER'
});

const normalizeManagedEmployeeIds = (ids) => {
  if (!Array.isArray(ids)) {
    throw createError('Verified manager scope is not configured', 503, 'AUTHORIZATION_NOT_CONFIGURED');
  }

  return [...new Set(ids.map((id) => parsePositiveInteger(id, 'managedEmployeeId')))];
};

// Requires a verified employeeId set by middleware; never falls back to auth userId.
const getEmployeePrincipal = (req) => {
  const principal = req.leaveAttendancePrincipal;
  if (!principal || principal.employeeId === undefined) {
    throw createError('Verified employee context is not configured', 503, 'AUTHENTICATION_NOT_CONFIGURED');
  }

  return {
    ...principal,
    employeeId: parsePositiveInteger(principal.employeeId, 'employeeId')
  };
};

// Ensures the caller is a manager with an explicit, validated employee scope array.
const getManagerPrincipal = (req) => {
  const principal = getEmployeePrincipal(req);
  if (principal.role !== PRINCIPAL_ROLE.MANAGER) {
    throw createError('Manager access required', 403, 'FORBIDDEN');
  }

  const managedEmployeeIds = normalizeManagedEmployeeIds(principal.managedEmployeeIds);

  return { ...principal, managedEmployeeIds };
};

// Rejects manager actions targeting employees outside their department scope.
const assertCanManageEmployee = (principal, employeeId) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  if (!principal.managedEmployeeIds.includes(id)) {
    throw createError('You are not authorized to manage this employee', 403, 'FORBIDDEN');
  }
};

module.exports = {
  PRINCIPAL_ROLE,
  assertCanManageEmployee,
  getEmployeePrincipal,
  getManagerPrincipal,
  normalizeManagedEmployeeIds
};

const { createError } = require('./leaveAttendanceErrors');
const { parsePositiveInteger } = require('./leaveAttendanceValidation');

// This module consumes only a principal supplied by trusted middleware; it never infers identity from request data.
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

const getManagerPrincipal = (req) => {
  const principal = getEmployeePrincipal(req);
  if (principal.role !== 'MANAGER') {
    throw createError('Manager access required', 403, 'FORBIDDEN');
  }

  if (!Array.isArray(principal.managedEmployeeIds)) {
    throw createError('Verified manager scope is not configured', 503, 'AUTHORIZATION_NOT_CONFIGURED');
  }

  const managedEmployeeIds = [...new Set(
    principal.managedEmployeeIds.map((id) => parsePositiveInteger(id, 'managedEmployeeId'))
  )];

  return { ...principal, managedEmployeeIds };
};

const assertCanManageEmployee = (principal, employeeId) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  if (!principal.managedEmployeeIds.includes(id)) {
    throw createError('You are not authorized to manage this employee', 403, 'FORBIDDEN');
  }
};

module.exports = {
  assertCanManageEmployee,
  getEmployeePrincipal,
  getManagerPrincipal
};

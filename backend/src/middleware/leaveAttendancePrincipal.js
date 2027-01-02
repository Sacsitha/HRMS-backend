const prisma = require('../config/prisma');
const ROLES = require('../config/roles');
const { createError } = require('../utils/leaveAttendanceErrors');
const { PRINCIPAL_ROLE } = require('../utils/leaveAttendancePrincipal');

// TODO: when Employee has departmentId (feature/auth-employee-management),
// return the ids of the other employees in the manager's department.
// Until then a manager has an empty scope, so every manager action is refused.
const resolveManagedEmployeeIds = async () => [];

// Runs after `authenticate`. Turns the verified login (req.auth.userId)
// into the principal the leave and attendance controllers expect.
const attachLeaveAttendancePrincipal = async (req, res, next) => {
  try {
    const userId = req.auth && req.auth.userId;
    if (!userId) {
      throw createError('Authentication is required', 401, 'UNAUTHENTICATED');
    }

    const employee = await prisma.employee.findUnique({
      where: { userId },
      select: { employeeId: true }
    });
    if (!employee) {
      throw createError('No employee profile is linked to this account', 403, 'EMPLOYEE_PROFILE_REQUIRED');
    }

    const assignments = await prisma.userRole.findMany({
      where: { userId },
      select: { role: { select: { roleName: true } } }
    });
    const isManager = assignments.some((item) => item.role.roleName === ROLES.DEPARTMENT_MANAGER);

    req.leaveAttendancePrincipal = {
      employeeId: employee.employeeId,
      role: isManager ? PRINCIPAL_ROLE.MANAGER : PRINCIPAL_ROLE.EMPLOYEE,
      managedEmployeeIds: isManager ? await resolveManagedEmployeeIds() : []
    };
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = attachLeaveAttendancePrincipal;

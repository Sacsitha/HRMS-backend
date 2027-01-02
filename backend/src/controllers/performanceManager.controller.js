const prisma = require("../config/prisma");
const AppError = require("../utils/AppError");
const {
  assertAllowedFields,
  isPositiveDatabaseInteger,
  parsePositiveInteger,
} = require("../utils/requestValidation");

const assignEmployeeManager = async (req, res, next) => {
  try {
    const employeeId = parsePositiveInteger(req.params.employeeId, "employeeId");
    const body = req.body || {};
    assertAllowedFields(body, ["managerId"], "Manager assignment");
    if (!Object.prototype.hasOwnProperty.call(body, "managerId")) {
      throw new AppError("managerId is required", 422, "VALIDATION_ERROR");
    }

    if (body.managerId !== null && !isPositiveDatabaseInteger(body.managerId)) {
      throw new AppError("managerId must be a positive integer or null", 422, "VALIDATION_ERROR");
    }
    const managerId = body.managerId;

    const updatedEmployee = await prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({
        where: { employeeId },
        select: { employeeId: true },
      });
      if (!employee) {
        throw new AppError("Employee not found", 404, "EMPLOYEE_NOT_FOUND");
      }

      if (managerId !== null) {
        if (managerId === employeeId) {
          throw new AppError("An employee cannot be their own manager", 422, "INVALID_MANAGER_ASSIGNMENT");
        }

        const manager = await tx.employee.findUnique({
          where: { employeeId: managerId },
          select: {
            employeeId: true,
            isActive: true,
            user: {
              select: {
                roles: { select: { role: { select: { roleName: true } } } },
              },
            },
          },
        });
        if (!manager || !manager.isActive) {
          throw new AppError("Manager must be an active employee", 422, "INVALID_MANAGER_ASSIGNMENT");
        }
        const managerRoles = manager.user?.roles.map(({ role }) => role.roleName) ?? [];
        if (!managerRoles.some((role) => ["Department Manager", "HR Manager"].includes(role))) {
          throw new AppError(
            "Manager must have the Department Manager or HR Manager role",
            422,
            "INVALID_MANAGER_ASSIGNMENT"
          );
        }

        const visited = new Set([employeeId]);
        let currentId = managerId;
        while (currentId !== null) {
          if (visited.has(currentId)) {
            throw new AppError("Manager assignment would create a reporting loop", 422, "MANAGER_LOOP");
          }
          visited.add(currentId);
          const current = await tx.employee.findUnique({
            where: { employeeId: currentId },
            select: { managerId: true },
          });
          if (!current) {
            throw new AppError("Manager reporting chain is invalid", 409, "INVALID_MANAGER_CHAIN");
          }
          currentId = current.managerId;
        }
      }

      return tx.employee.update({
        where: { employeeId },
        data: { managerId },
        select: { employeeId: true, managerId: true },
      });
    }, { isolationLevel: "Serializable" });

    res.json({
      success: true,
      message: managerId === null ? "Manager assignment cleared" : "Manager assigned successfully",
      data: updatedEmployee,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { assignEmployeeManager };

const models = require("../models");
const { isManagerNameMatch } = require("../utils/employeeManagerAccess");

const HR_ROLES = ["System Admin", "HR Manager", "HR Officer"];

/**
 * Allows HR, the employee, or an assigned department manager to view employee records.
 * Manager access is derived from the active employment record, never from request-supplied identity.
 */
function authorizeEmployeeAccess(req, res, next) {
    const employeeId = Number(req.params.employeeId);
    if (!Number.isSafeInteger(employeeId) || employeeId < 1) {
        return res.status(400).json({ error: "A valid employee ID is required." });
    }

    return (async () => {
        try {
            const [hrAssignment, employee] = await Promise.all([
                models.userRole.findFirst({
                    where: {
                        userId: req.auth.userId,
                        role: { roleName: { in: HR_ROLES } }
                    },
                    select: { userId: true }
                }),
                models.employee.findBy({
                    where: { employeeId },
                    select: {
                        userId: true,
                        employmentRecords: {
                            where: { endDate: null },
                            select: { managerName: true }
                        }
                    }
                })
            ]);

            if (!employee) {
                return res.status(404).json({ error: "Employee not found." });
            }
            if (hrAssignment || employee.userId === req.auth.userId) {
                return next();
            }
            const managerAssignment = await models.userRole.findFirst({
                where: {
                    userId: req.auth.userId,
                    role: { roleName: { in: ["Department Manager"] } }
                },
                select: { userId: true }
            });
            if (!managerAssignment) {
                return res.status(403).json({ error: "You are not authorized to access this employee's records." });
            }
            const manager = await models.employee.findFirst({
                where: { userId: req.auth.userId, deletedAt: null },
                select: { fullName: true }
            });
            if (
                manager
                && employee.employmentRecords.some((record) =>
                    isManagerNameMatch(manager.fullName, record.managerName),
                )
            ) {
                return next();
            }
            return res.status(403).json({ error: "You are not authorized to access this employee's records." });
        } catch (error) {
            console.error(
                "Unable to authorize employee access:",
                error && (error.code || error.name) ? error.code || error.name : "Unknown error"
            );
            return res.status(500).json({ error: "Unable to authorize employee access." });
        }
    })();
}

module.exports = authorizeEmployeeAccess;

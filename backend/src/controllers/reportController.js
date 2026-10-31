const prisma = require("../config/prisma");

const getEmployeeReport = async (req, res) => {
    try {
        const employees = await prisma.employee.findMany({
            select: {
                employeeId: true
            },
            orderBy: {
                employeeId: "asc"
            }
        });

        return res.status(200).json({
            success: true,
            message: "Employee report retrieved successfully",
            data: {
                total: employees.length,
                employees
            }
        });
    } catch (error) {
        console.error("Get employee report error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve employee report",
            error: {
                code: "INTERNAL_SERVER_ERROR"
            }
        });
    }
};

module.exports = {
    getEmployeeReport
};

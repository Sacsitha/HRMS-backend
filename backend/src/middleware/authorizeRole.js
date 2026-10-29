const prisma = require("../config/prisma");

function authorizeRole(roleName) {
    return async function roleAuthorization(req, res, next) {
        try {
            const assignment = await prisma.userRole.findFirst({
                where: {
                    userId: req.auth.userId,
                    role: { roleName }
                },
                select: { userId: true }
            });

            if (!assignment) {
                return res.status(403).json({ error: "You are not authorized to perform this action." });
            }

            return next();
        } catch (error) {
            console.error(
                "Unable to authorize request:",
                error && (error.code || error.name) ? error.code || error.name : "Unknown error"
            );
            return res.status(500).json({ error: "Unable to authorize request." });
        }
    };
}

module.exports = authorizeRole;

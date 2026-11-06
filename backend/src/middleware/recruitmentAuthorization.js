const recruitmentRoles = new Set([
    "System Admin",
    "HR Manager",
    "HR Officer",
    "Recruiter"
]);

function getRecruitmentPrincipal(req) {
    const principal = req.user;
    if (!principal || typeof principal !== "object" || !Array.isArray(principal.roles)) {
        return null;
    }

    return principal.roles.some((role) => recruitmentRoles.has(role));
}

function requireRecruitmentRole(req, res, next) {
    if (!req.user) {
        return res.status(401).json({
            success: false,
            error: {
                code: "AUTHENTICATION_REQUIRED",
                message: "Authentication is required"
            }
        });
    }

    if (getRecruitmentPrincipal(req) !== true) {
        return res.status(403).json({
            success: false,
            error: {
                code: "FORBIDDEN",
                message: "A recruitment role is required"
            }
        });
    }

    return next();
}

module.exports = {
    getRecruitmentPrincipal,
    requireRecruitmentRole
};

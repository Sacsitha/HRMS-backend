const normalizeRoleName = (roleName) =>
    roleName.replace(/[^a-z0-9]/gi, "").toUpperCase();

const collectRoleNames = (value, roleNames) => {
    if (typeof value === "string") {
        roleNames.push(normalizeRoleName(value));
        return;
    }

    if (Array.isArray(value)) {
        value.forEach((role) => collectRoleNames(role, roleNames));
        return;
    }

    if (value && typeof value === "object") {
        if (typeof value.roleName === "string") {
            collectRoleNames(value.roleName, roleNames);
        }
        if (typeof value.name === "string") {
            collectRoleNames(value.name, roleNames);
        }
        if (value.role) {
            collectRoleNames(value.role, roleNames);
        }
    }
};

// Check the authenticated user's direct role claim or many-to-many role data.
const isSystemAdmin = (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: "Authentication is required.",
            error: {
                code: "UNAUTHENTICATED"
            }
        });
    }

    const roleNames = [];
    collectRoleNames(req.user.role, roleNames);
    collectRoleNames(req.user.roles, roleNames);
    collectRoleNames(req.user.userRoles, roleNames);

    if (!roleNames.includes("SYSTEMADMIN")) {
        return res.status(403).json({
            success: false,
            message: "Access denied. System Administrator only.",
            error: {
                code: "FORBIDDEN"
            }
        });
    }

    next();
};

module.exports = {
    isSystemAdmin
};
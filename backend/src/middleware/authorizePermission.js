const authorizeRole = require("./authorizeRole");
const { getRolesForPermission } = require("../config/rolePermissions");

function authorizePermission(permission) {
    const roleNames = getRolesForPermission(permission);
    if (roleNames.length === 0) {
        // Fail during route setup rather than creating a permission check that could fail open.
        throw new Error(`No roles are configured for permission "${permission}".`);
    }

    return authorizeRole(...roleNames);
}

module.exports = authorizePermission;

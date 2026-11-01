// This is the source of truth for endpoint permissions; roles with no entries are denied those actions.
const ROLE_PERMISSIONS = Object.freeze({
    "System Admin": [
        "employees:read",
        "employees:update",
        "departments:read",
        "departments:manage",
        "positions:read",
        "positions:manage",
        "employees:employment:manage",
        "employees:offboard"
    ],
    "HR Manager": [
        "employees:read",
        "employees:update",
        "departments:read",
        "departments:manage",
        "positions:read",
        "positions:manage",
        "employees:employment:manage",
        "employees:offboard"
    ],
    "HR Officer": [
        "employees:read",
        "employees:update",
        "departments:read",
        "departments:manage",
        "positions:read",
        "positions:manage",
        "employees:employment:manage"
    ],
    "Department Manager": [],
    Recruiter: [],
    Employee: []
});

function getRolesForPermission(permission) {
    return Object.entries(ROLE_PERMISSIONS)
        .filter(([, permissions]) => permissions.includes(permission))
        .map(([roleName]) => roleName);
}

module.exports = { ROLE_PERMISSIONS, getRolesForPermission };

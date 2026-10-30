// This is the source of truth for endpoint permissions; roles with no entries are denied those actions.
const ROLE_PERMISSIONS = Object.freeze({
    "System Admin": ["employees:read", "employees:update"],
    "HR Manager": ["employees:read", "employees:update"],
    "HR Officer": ["employees:read", "employees:update"],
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

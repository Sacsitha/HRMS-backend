// This is the source of truth for endpoint permissions; roles with no entries are denied those actions.
const ROLE_PERMISSIONS = Object.freeze({
    "System Admin": [
        "employees:read",
        "employees:create",
        "employees:update",
        "employees:delete",
        "departments:read",
        "departments:manage",
        "departments:delete",
        "positions:read",
        "positions:manage",
        "positions:delete",
        "employees:employment:manage",
        "employees:offboard",
        "performance:goals:read",
        "performance:goals:write",
        "performance:evaluations:read",
        "performance:evaluations:write",
        "performance:evaluations:drafts:read",
        "performance:evaluations:notes:read",
        "performance:evaluations:admin",
        "performance:feedback:read",
        "performance:feedback:write",
        "performance:feedback:admin",
        "performance:history:read"
    ],
    "HR Manager": [
        "employees:read",
        "employees:create",
        "employees:update",
        "employees:delete",
        "departments:read",
        "departments:manage",
        "departments:delete",
        "positions:read",
        "positions:manage",
        "positions:delete",
        "employees:employment:manage",
        "employees:offboard",
        "performance:goals:read",
        "performance:goals:write",
        "performance:evaluations:read",
        "performance:evaluations:write",
        "performance:evaluations:drafts:read",
        "performance:evaluations:notes:read",
        "performance:evaluations:admin",
        "performance:feedback:read",
        "performance:feedback:write",
        "performance:feedback:admin",
        "performance:history:read"
    ],
    "HR Officer": [
        "employees:read",
        "employees:create",
        "employees:update",
        "departments:read",
        "departments:manage",
        "positions:read",
        "positions:manage",
        "employees:employment:manage",
        "performance:goals:read",
        "performance:evaluations:read",
        "performance:feedback:read",
        "performance:history:read"
    ],
    "Department Manager": [
        "employees:read",
        "employees:update",
        "departments:read",
        "positions:read"
    ],
    Recruiter: [],
    Employee: []
});

function getRolesForPermission(permission) {
    return Object.entries(ROLE_PERMISSIONS)
        .filter(([, permissions]) => permissions.includes(permission))
        .map(([roleName]) => roleName);
}

module.exports = { ROLE_PERMISSIONS, getRolesForPermission };

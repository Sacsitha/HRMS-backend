// This is the source of truth for endpoint permissions; roles with no entries are denied those actions.
const ROLE_PERMISSIONS = Object.freeze({
    "System Admin": [
        "employees:read",
        "employees:create",
        "employees:update",
        "employees:delete",
        "departments:read",
        "positions:read",
        "positions:manage",
        "positions:delete",
        "employees:employment:manage",
        "employees:offboard"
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
        "performance:evaluations:team:read",
        "performance:evaluations:write",
        "performance:evaluations:drafts:read",
        "performance:evaluations:notes:read",
        "performance:evaluations:admin",
        "performance:feedback:read",
        "performance:feedback:write",
        "performance:feedback:admin",
        "performance:history:read",
        "performance:manager:assign",
        "payroll:view",
        "payroll:validate",
        "payroll:approve",
        "payroll:reject",
        "payroll:self:read"
    ],
    "HR Officer": [
        "employees:read",
        "employees:create",
        "employees:update",
        "departments:read",
        "positions:read",
        "positions:manage",
        "employees:employment:manage",
        "performance:goals:read",
        "performance:evaluations:read",
        "performance:evaluations:team:read",
        "performance:evaluations:notes:read",
        "performance:feedback:read",
        "performance:history:read",
        "payroll:view",
        "payroll:validate",
        "payroll:self:read"
    ],
    "Department Manager": [
        "performance:goals:read",
        "performance:goals:write",
        "performance:evaluations:read",
        "performance:evaluations:team:read",
        "performance:evaluations:write",
        "performance:evaluations:drafts:read",
        "performance:evaluations:notes:read",
        "performance:feedback:read",
        "performance:feedback:write",
        "performance:history:read",
        "employees:read",
        "employees:update",
        "departments:read",
        "positions:read"
    ],
    Recruiter: [],
    Employee: [
        "performance:goals:read",
        "performance:evaluations:read",
        "performance:evaluations:notes:read",
        "performance:history:read",
        "payroll:self:read"
    ]
});

function getRolesForPermission(permission) {
    return Object.entries(ROLE_PERMISSIONS)
        .filter(([, permissions]) => permissions.includes(permission))
        .map(([roleName]) => roleName);
}

module.exports = { ROLE_PERMISSIONS, getRolesForPermission };

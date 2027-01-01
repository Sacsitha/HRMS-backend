export const EMPLOYEE_WORKSPACE_ROLES = [
  "System Admin",
  "HR Manager",
  "HR Officer",
];

export function hasRole(roles, roleName) {
  return Array.isArray(roles) && roles.includes(roleName);
}

export function canManageEmployeeWorkspace(roles) {
  return Array.isArray(roles) && roles.some((role) => EMPLOYEE_WORKSPACE_ROLES.includes(role));
}

export function getRoleSafeView(view, roles) {
  if (
    hasRole(roles, "Employee")
    && ["reports", "directory", "departments", "positions", "recruitment"].includes(view)
  ) {
    return "dashboard";
  }

  if (
    ["directory", "departments", "positions"].includes(view)
    && !canManageEmployeeWorkspace(roles)
  ) {
    return "dashboard";
  }

  return view;
}

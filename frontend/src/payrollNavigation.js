export function payrollViewForRoles(roles = []) {
  const assignedRoles = Array.isArray(roles) ? roles : [];
  const canManagePayroll = assignedRoles.includes("HR Manager") || assignedRoles.includes("HR Officer");
  return assignedRoles.includes("Employee") && !canManagePayroll ? "my-payslip" : "payroll";
}

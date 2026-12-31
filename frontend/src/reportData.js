export const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const reportTypes = [
  {
    id: "attendance",
    name: "Attendance Report",
    description: "Attendance records for the selected month. Requires verified manager scope.",
    icon: "A",
    apiPath: "/api/v1/attendance/report",
  },
  {
    id: "leave",
    name: "Leave Report",
    description: "Leave requests recorded during the selected month.",
    icon: "L",
    apiPath: "/api/v1/reports/leave-requests",
  },
  {
    id: "payroll",
    name: "Payroll Report",
    description: "Payroll reporting is not available in the current API.",
    icon: "$",
    apiPath: null,
  },
  {
    id: "headcount",
    name: "Headcount Report",
    description: "Total employee count. Department breakdown is not provided by the API.",
    icon: "H",
    apiPath: "/api/v1/reports/employees",
  },
];

export function formatReportValue(value, format) {
  if (format === "currency") {
    return `LKR ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)}`;
  }
  if (format === "percent") return `${value}%`;
  if (typeof value === "number") {
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
  }
  return value ?? "";
}

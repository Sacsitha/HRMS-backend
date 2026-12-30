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
    description: "Monthly attendance summary",
    icon: "A",
  },
  {
    id: "leave",
    name: "Leave Report",
    description: "Leave usage by department",
    icon: "L",
  },
  {
    id: "payroll",
    name: "Payroll Report",
    description: "Salary disbursement summary",
    icon: "$",
  },
  {
    id: "headcount",
    name: "Headcount Report",
    description: "Employee count by department",
    icon: "H",
  },
];

const employees = [
  { name: "Amara Perera", department: "Engineering", salary: 185000 },
  { name: "Nimal Fernando", department: "Product & Design", salary: 165000 },
  { name: "Sajani Silva", department: "Operations", salary: 142000 },
  { name: "Kasun Jayasuriya", department: "Sales & Marketing", salary: 158000 },
  { name: "Tharushi Wickramasinghe", department: "Finance", salary: 172000 },
  { name: "Dilan Perera", department: "Human Resources", salary: 148000 },
  { name: "Maya Fernando", department: "Engineering", salary: 198000 },
  { name: "Ruwan Silva", department: "Operations", salary: 136000 },
];

const departments = [
  { name: "Engineering", headcount: 44 },
  { name: "Product & Design", headcount: 20 },
  { name: "Operations", headcount: 18 },
  { name: "Sales & Marketing", headcount: 16 },
  { name: "Finance", headcount: 14 },
  { name: "Human Resources", headcount: 12 },
];

function getPeriodSeed(month, year) {
  return Number(year) * 17 + Number(month) * 31;
}

function getWorkingDays(month, year) {
  const daysInMonth = new Date(Number(year), Number(month), 0).getDate();
  let workingDays = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const weekDay = new Date(Number(year), Number(month) - 1, day).getDay();
    if (weekDay !== 0 && weekDay !== 6) workingDays += 1;
  }
  return workingDays;
}

function formatReportDate(year, month, day) {
  return new Date(Number(year), Number(month) - 1, day).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function attendanceReport(month, year, seed) {
  const workingDays = getWorkingDays(month, year);
  const rows = employees.map((employee, index) => {
    const absent = (seed + index * 7) % 3;
    const leave = (seed + index * 5) % 2;
    const present = workingDays - absent - leave;
    return {
      employee: employee.name,
      department: employee.department,
      workingDays,
      present,
      leave,
      absent,
      attendanceRate: Math.round((present / workingDays) * 100),
    };
  });
  const averageAttendance = Math.round(
    rows.reduce((total, row) => total + row.attendanceRate, 0) / rows.length,
  );

  return {
    columns: [
      { key: "employee", label: "Employee" },
      { key: "department", label: "Department" },
      { key: "workingDays", label: "Working Days" },
      { key: "present", label: "Present" },
      { key: "leave", label: "Leave" },
      { key: "absent", label: "Absent" },
      { key: "attendanceRate", label: "Attendance", format: "percent" },
    ],
    rows,
    summary: [
      { label: "Employees tracked", value: rows.length },
      { label: "Working days", value: workingDays },
      { label: "Average attendance", value: averageAttendance, format: "percent" },
    ],
  };
}

function leaveReport(month, year, seed) {
  const daysInMonth = new Date(Number(year), Number(month), 0).getDate();
  const leaveTypes = ["Annual Leave", "Medical Leave", "Personal Leave", "Annual Leave"];
  const statuses = ["Approved", "Approved", "Pending", "Approved", "Rejected", "Pending", "Approved", "Approved"];
  const rows = employees.map((employee, index) => {
    const totalDays = 1 + ((seed + index * 3) % 3);
    const maxStartDay = daysInMonth - totalDays + 1;
    const startDay = 1 + ((seed + index * 7) % maxStartDay);
    const endDay = startDay + totalDays - 1;
    return {
      employee: employee.name,
      department: employee.department,
      leaveType: leaveTypes[(seed + index) % leaveTypes.length],
      startDate: formatReportDate(year, month, startDay),
      endDate: formatReportDate(year, month, endDay),
      totalDays,
      status: statuses[(seed + index) % statuses.length],
    };
  });
  const approvedDays = rows
    .filter((row) => row.status === "Approved")
    .reduce((total, row) => total + row.totalDays, 0);

  return {
    columns: [
      { key: "employee", label: "Employee" },
      { key: "department", label: "Department" },
      { key: "leaveType", label: "Leave Type" },
      { key: "startDate", label: "Start Date" },
      { key: "endDate", label: "End Date" },
      { key: "totalDays", label: "Days" },
      { key: "status", label: "Status" },
    ],
    rows,
    summary: [
      { label: "Leave requests", value: rows.length },
      { label: "Approved leave days", value: approvedDays },
      { label: "Pending requests", value: rows.filter((row) => row.status === "Pending").length },
    ],
  };
}

function payrollReport(seed) {
  const rows = employees.map((employee, index) => {
    const allowances = 8000 + ((seed + index * 4) % 8) * 1000;
    const overtime = ((seed + index * 3) % 7) * 1500;
    const grossPay = employee.salary + allowances + overtime;
    const deductions = Math.round(grossPay * (0.07 + ((seed + index) % 3) * 0.01));
    return {
      employee: employee.name,
      department: employee.department,
      baseSalary: employee.salary,
      allowances,
      overtime,
      deductions,
      netPay: grossPay - deductions,
    };
  });
  const totals = rows.reduce(
    (result, row) => ({
      gross: result.gross + row.baseSalary + row.allowances + row.overtime,
      deductions: result.deductions + row.deductions,
      net: result.net + row.netPay,
    }),
    { gross: 0, deductions: 0, net: 0 },
  );

  return {
    columns: [
      { key: "employee", label: "Employee" },
      { key: "department", label: "Department" },
      { key: "baseSalary", label: "Base Salary (LKR)", format: "currency" },
      { key: "allowances", label: "Allowances (LKR)", format: "currency" },
      { key: "overtime", label: "Overtime (LKR)", format: "currency" },
      { key: "deductions", label: "Deductions (LKR)", format: "currency" },
      { key: "netPay", label: "Net Pay (LKR)", format: "currency" },
    ],
    rows,
    summary: [
      { label: "Gross payroll (LKR)", value: totals.gross, format: "currency" },
      { label: "Total deductions (LKR)", value: totals.deductions, format: "currency" },
      { label: "Net payroll (LKR)", value: totals.net, format: "currency" },
    ],
  };
}

function headcountReport(month, year, seed) {
  const rows = departments.map((department, index) => {
    const totalEmployees = Math.max(
      5,
      department.headcount + ((seed + index * 11) % 7) - 3,
    );
    const onLeave = Math.max(0, Math.round(totalEmployees * 0.04));
    const inactive = Math.max(0, Math.round(totalEmployees * 0.03));
    return {
      department: department.name,
      totalEmployees,
      active: totalEmployees - onLeave - inactive,
      onLeave,
      inactive,
      newHires: (seed + index * 5) % 4,
    };
  });
  const totals = rows.reduce(
    (result, row) => ({
      employees: result.employees + row.totalEmployees,
      active: result.active + row.active,
      onLeave: result.onLeave + row.onLeave,
      newHires: result.newHires + row.newHires,
    }),
    { employees: 0, active: 0, onLeave: 0, newHires: 0 },
  );

  return {
    columns: [
      { key: "department", label: "Department" },
      { key: "totalEmployees", label: "Headcount" },
      { key: "active", label: "Active" },
      { key: "onLeave", label: "On Leave" },
      { key: "inactive", label: "Inactive" },
      { key: "newHires", label: "New Hires" },
    ],
    rows,
    summary: [
      { label: "Total employees", value: totals.employees },
      { label: "Active employees", value: totals.active },
      { label: "Employees on leave", value: totals.onLeave },
    ],
  };
}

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

export function createReport(reportType, selectedMonth, selectedYear) {
  const seed = getPeriodSeed(selectedMonth, selectedYear);
  const generatedAt = new Date().toISOString();
  const period = `${months[Number(selectedMonth) - 1]} ${selectedYear}`;
  let details;

  if (reportType.id === "attendance") {
    details = attendanceReport(selectedMonth, selectedYear, seed);
  } else if (reportType.id === "leave") {
    details = leaveReport(selectedMonth, selectedYear, seed);
  } else if (reportType.id === "payroll") {
    details = payrollReport(seed);
  } else {
    details = headcountReport(selectedMonth, selectedYear, seed);
  }

  return {
    ...reportType,
    ...details,
    id: `${reportType.id}-${selectedYear}-${selectedMonth}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    period,
    generatedBy: "Jane Doe (HR Manager)",
    generatedAt,
    dataSource: "Temporary sample data for demonstration",
  };
}

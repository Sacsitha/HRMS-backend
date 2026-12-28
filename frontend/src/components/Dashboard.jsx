import { useMemo } from "react";

export const dashboardRoles = [
  "System Administrator",
  "HR Manager",
  "HR Officer",
  "CEO",
  "Department Manager",
  "Employee",
  "Recruiter",
  "Payroll Officer",
  "Training Coordinator",
];

const roleDashboards = {
  "System Administrator": {
    greeting: "System overview",
    subtitle: "Monitor access, platform health, and security activity.",
    metrics: [
      ["Active users", "248", "Across all departments"],
      ["Roles configured", "9", "Role-based access"],
      ["Security alerts", "2", "Require review"],
      ["Backup health", "100%", "Last backup completed"],
    ],
    sections: [
      { title: "Security activity", items: ["Unusual sign-in flagged · 10:42 AM", "Role permissions reviewed · 9:18 AM", "Daily backup completed · 2:00 AM"] },
      { title: "System health", items: ["Authentication services · Operational", "Database backups · Up to date", "User activity monitoring · Active"] },
    ],
  },
  "HR Manager": {
    greeting: "Welcome back, Jane",
    subtitle: "Here’s your workforce overview for today.",
    metrics: [
      ["Total Employees", "124", "Across all departments"],
      ["Pending Leave Requests", "8", "Awaiting review"],
      ["Open Vacancies", "3", "Across 2 departments"],
      ["Present Today", "98", "79% of workforce"],
    ],
    sections: [
      { title: "Recent activity", items: ["Nimal Perera applied for annual leave · 2h ago", "New candidate added to Software Engineer · 3h ago", "Monthly attendance report is ready · 5h ago"] },
    ],
  },
  "HR Officer": {
    greeting: "Good morning",
    subtitle: "Your people operations queue for today.",
    metrics: [
      ["Employee Records", "124", "Records in directory"],
      ["Attendance Exceptions", "6", "Need verification"],
      ["Leave To Process", "8", "Pending requests"],
      ["Documents To Verify", "4", "Awaiting review"],
    ],
    sections: [
      { title: "Today’s operations", items: ["Verify 4 employee documents", "Review 6 attendance exceptions", "Update 3 employee records"] },
      { title: "Recent activity", items: ["New employee profile created · 9:40 AM", "Attendance correction submitted · 9:15 AM", "Training records updated · Yesterday"] },
    ],
  },
  CEO: {
    greeting: "Executive overview",
    subtitle: "A high-level view of workforce health and activity.",
    metrics: [
      ["Total Workforce", "124", "Across all departments"],
      ["Attendance Rate", "94%", "This month"],
      ["Open Positions", "3", "Active vacancies"],
      ["Retention Watch", "6", "Employees to review"],
    ],
    sections: [
      { title: "Workforce insights", items: ["Headcount is steady compared with last month", "Engineering has 2 open roles", "Monthly workforce report is ready to review"] },
      { title: "Reports", items: ["Workforce summary · Updated today", "Attendance trends · Updated today", "Recruitment overview · Updated yesterday"] },
    ],
  },
  "Department Manager": {
    greeting: "Welcome back",
    subtitle: "Here’s how your team is doing today.",
    metrics: [
      ["Team Members", "24", "In your department"],
      ["Present Today", "22", "92% of your team"],
      ["Leave Requests", "3", "Awaiting your review"],
      ["Objectives On Track", "86%", "Current review cycle"],
    ],
    sections: [
      { title: "Team activity", items: ["Annual leave request from Nimal Perera · 2h ago", "Performance objective updated · 10:20 AM", "Team attendance is 92% today"] },
      { title: "Upcoming", items: ["Performance check-in · Today, 2:00 PM", "Training: Communication skills · Thursday", "Leave calendar · 2 team members next week"] },
    ],
  },
  Employee: {
    greeting: "Good morning",
    subtitle: "Welcome back. Here’s your personal HR overview.",
    leaveBalances: [
      ["Annual Leave Remaining", "14", "days"],
      ["Medical Leave Remaining", "7", "days"],
      ["Casual Leave Remaining", "5", "days"],
    ],
    attendance: "96%",
  },
  Recruiter: {
    greeting: "Recruitment overview",
    subtitle: "Keep every role and candidate moving forward.",
    metrics: [
      ["Open Vacancies", "3", "Across 2 departments"],
      ["Active Candidates", "42", "In the hiring pipeline"],
      ["Interviews This Week", "8", "Scheduled"],
      ["Offers Pending", "2", "Awaiting response"],
    ],
    sections: [
      { title: "Hiring pipeline", items: ["Software Engineer · 18 candidates", "Product Designer · 14 candidates", "Operations Executive · 10 candidates"] },
      { title: "Upcoming interviews", items: ["A. Perera · Software Engineer · 10:30 AM", "M. Silva · Product Designer · 1:00 PM", "R. Fernando · Operations Executive · 3:15 PM"] },
    ],
  },
  "Payroll Officer": {
    greeting: "Payroll overview",
    subtitle: "Review payroll readiness and items requiring attention.",
    metrics: [
      ["Employees In Payroll", "124", "Current pay cycle"],
      ["Payroll Progress", "82%", "Validation complete"],
      ["Exceptions To Review", "2", "Before processing"],
      ["Next Pay Date", "30 Nov", "Upcoming pay run"],
    ],
    sections: [
      { title: "Payroll checklist", items: ["Employee changes imported", "Tax and deduction review in progress", "2 salary exceptions need verification"] },
      { title: "Recent activity", items: ["Payroll draft updated · 11:10 AM", "Benefits deductions synced · 9:45 AM", "Previous payslips published · Yesterday"] },
    ],
  },
  "Training Coordinator": {
    greeting: "Learning & development",
    subtitle: "Track programs, participation, and certifications.",
    metrics: [
      ["Active Programs", "12", "Currently available"],
      ["Enrollments", "86", "Across all programs"],
      ["Completion Rate", "78%", "This quarter"],
      ["Certifications Due", "5", "Due in the next 30 days"],
    ],
    sections: [
      { title: "Program activity", items: ["Leadership essentials · 24 enrolled", "Workplace safety · 18 enrolled", "Communication skills · 15 enrolled"] },
      { title: "Upcoming sessions", items: ["Workplace safety · Thursday, 10:00 AM", "Leadership essentials · Friday, 1:00 PM", "New employee orientation · Monday, 9:00 AM"] },
    ],
  },
};

const leaveRequests = [
  { employee: "Nimal Perera", type: "Annual", date: "12 Nov", status: "Pending" },
  { employee: "Amara Perera", type: "Annual", date: "23 Nov", status: "Rejected" },
  { employee: "Nimal Thilaka", type: "Casual", date: "4 Nov", status: "Approved" },
  { employee: "Wimal Thilaka", type: "Medical", date: "13 Oct", status: "Pending" },
  { employee: "Mala Thilaka", type: "Casual", date: "7 Oct", status: "Rejected" },
];

function ManagerLeaveRequests() {
  return (
    <section aria-labelledby="leave-requests-heading" className="dashboard-panel leave-requests-panel">
      <div className="dashboard-panel-heading">
        <div>
          <h2 id="leave-requests-heading">Recent Leave Requests</h2>
          <p>Latest employee requests and their status</p>
        </div>
        <button className="dashboard-text-button" type="button">View all</button>
      </div>
      <div className="dashboard-table-scroll">
        <table className="dashboard-table">
          <thead>
            <tr><th scope="col">Employee</th><th scope="col">Type</th><th scope="col">Date</th><th scope="col">Status</th></tr>
          </thead>
          <tbody>
            {leaveRequests.map((request) => (
              <tr key={`${request.employee}-${request.date}`}>
                <td>{request.employee}</td><td>{request.type}</td><td>{request.date}</td>
                <td><span className={`status-pill status-${request.status.toLowerCase()}`}>{request.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function InformationPanel({ title, items }) {
  return (
    <section className="dashboard-panel">
      <div className="dashboard-panel-heading">
        <div><h2>{title}</h2><p>Latest updates</p></div>
      </div>
      <ul className="dashboard-activity-list">
        {items.map((item) => <li key={item}><span aria-hidden="true" className="activity-dot" />{item}</li>)}
      </ul>
    </section>
  );
}

function EmployeeDashboard({ data }) {
  return (
    <>
      <section className="employee-welcome-card">
        <div><p>Welcome Back</p><h2>{data.greeting}</h2></div>
        <time dateTime={new Date().toISOString().slice(0, 10)}>
          {new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
        </time>
      </section>
      <section aria-label="Your leave balances" className="employee-leave-list">
        {data.leaveBalances.map(([label, amount, unit]) => (
          <article className="employee-balance-card" key={label}>
            <h2>{label}</h2><p><strong>{amount}</strong><span>{unit}</span></p>
          </article>
        ))}
        <article className="employee-balance-card employee-attendance-card">
          <h2>Attendance This Month</h2><p><strong>{data.attendance}</strong></p>
        </article>
      </section>
    </>
  );
}

export default function Dashboard({ activeRole, onRoleChange }) {
  const data = roleDashboards[activeRole] ?? roleDashboards["HR Manager"];
  const isEmployee = activeRole === "Employee";
  const today = useMemo(() => new Intl.DateTimeFormat("en", {
    weekday: "long", day: "numeric", month: "short", year: "numeric",
  }).format(new Date()), []);

  return (
    <div className={`dashboard-page${isEmployee ? " dashboard-page-employee" : ""}`}>
      <header className="dashboard-page-heading">
        <div>
          <p className="dashboard-eyebrow">HRMS WORKSPACE <span>·</span> DEMO DATA</p>
          <h1>Dashboard</h1>
          <p className="dashboard-subtitle">{data.subtitle}</p>
        </div>
        <label className="role-preview-control">
          <span>Preview role</span>
          <select aria-label="Preview dashboard role" onChange={(event) => onRoleChange(event.target.value)} value={activeRole}>
            {dashboardRoles.map((role) => <option key={role} value={role}>{role}</option>)}
          </select>
        </label>
      </header>

      {isEmployee ? (
        <EmployeeDashboard data={data} />
      ) : (
        <>
          <div className="dashboard-date">{today}</div>
          <section aria-label="Key metrics" className="dashboard-metrics">
            {data.metrics.map(([label, value, detail]) => (
              <article className="dashboard-metric-card" key={label}>
                <p>{label}</p><strong>{value}</strong><span>{detail}</span>
              </article>
            ))}
          </section>
          <div className={`dashboard-lower-grid${activeRole === "HR Manager" ? " dashboard-manager-grid" : ""}`}>
            {activeRole === "HR Manager" && <ManagerLeaveRequests />}
            {data.sections.map((section) => <InformationPanel key={section.title} {...section} />)}
          </div>
        </>
      )}
    </div>
  );
}

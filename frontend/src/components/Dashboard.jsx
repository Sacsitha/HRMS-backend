import { useMemo } from "react";

function MetricCard({ detail, label, value }) {
  return (
    <article className="dashboard-metric-card">
      <p>{label}</p>
      <strong>{value}</strong>
      <span>{detail}</span>
    </article>
  );
}

function InformationPanel({ items, title }) {
  return (
    <section className="dashboard-panel">
      <div className="dashboard-panel-heading">
        <div><h2>{title}</h2><p>Current totals from the HRMS database</p></div>
      </div>
      {items.length > 0 ? (
        <ul className="dashboard-activity-list">
          {items.map(([label, value]) => <li key={label}><span aria-hidden="true" className="activity-dot" />{label}: {value}</li>)}
        </ul>
      ) : <p>No records are available for this period.</p>}
    </section>
  );
}

const employeeQuickLinks = [
  { label: "Attendance", view: "attendance", description: "View your attendance records." },
  { label: "Performance", view: "performance", description: "Review your goals and evaluations." },
  { label: "AI Chatbot", view: "chatbot", description: "Get help from the HR assistant." },
];

function EmployeeQuickLinks({ onNavigate }) {
  return (
    <section aria-labelledby="employee-quick-links-title" className="employee-quick-links">
      <h2 id="employee-quick-links-title">Quick access</h2>
      <div className="employee-quick-links-grid">
        {employeeQuickLinks.map(({ description, label, view }) => (
          <button
            aria-label={label}
            className="employee-quick-link"
            key={view}
            onClick={() => onNavigate(view)}
            type="button"
          >
            <strong>{label}</strong>
            <span>{description}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function EmptyDashboard({ activeRole, displayName, onNavigate }) {
  return (
    <div className="dashboard-page">
      <header className="dashboard-page-heading">
        <div>
          <p className="dashboard-eyebrow">HRMS WORKSPACE · {activeRole.toUpperCase()}</p>
          <h1>Dashboard</h1>
          <p className="dashboard-subtitle">Welcome, {displayName}.</p>
        </div>
      </header>
      {activeRole === "Employee" && <EmployeeQuickLinks onNavigate={onNavigate} />}
      <section className="dashboard-panel" role="status">
        <div className="dashboard-panel-heading">
          <div>
            <h2>Dashboard data is not available</h2>
            <p>This account does not have a supported dashboard data source yet.</p>
          </div>
        </div>
        <p>Once this role’s HR data is available through the backend, it will appear here.</p>
      </section>
    </div>
  );
}

export default function Dashboard({ activeRole, dashboardSummary, onNavigate, user }) {
  const today = useMemo(() => new Intl.DateTimeFormat("en", {
    weekday: "long", day: "numeric", month: "short", year: "numeric",
  }).format(new Date()), []);
  const displayName = user?.employee?.fullName || user?.email || "there";
  const data = dashboardSummary;

  if (!data) return <EmptyDashboard activeRole={activeRole} displayName={displayName} onNavigate={onNavigate} />;

  let title = "Dashboard";
  let subtitle = `Welcome, ${displayName}.`;
  let metrics = [];
  let panels = [];

  // The backend returns a role-specific summary kind; render only fields supported by that contract.
  if (data.kind === "organization") {
    title = "Workforce overview";
    metrics = [
      { label: "Total Employees", value: data.headcount.totalEmployees, detail: "Employee records in the database" },
      { label: "Active Employees", value: data.headcount.activeEmployees, detail: `${data.headcount.inactiveEmployees} inactive` },
      { label: "Pending Leave Requests", value: data.leave.pending, detail: `${data.leave.total} total requests` },
      { label: "Open Vacancies", value: data.recruitment.vacancies.open, detail: `${data.recruitment.applicants.total} job applications` },
    ];
    panels = [
      {
        title: "Today's attendance",
        items: [
          ["Attendance records", data.attendance.records],
          ["Present", data.attendance.present],
          ["Absent", data.attendance.absent],
        ],
      },
      {
        title: "Department headcount",
        items: data.headcount.byDepartment.map((department) => [department.name, department.totalEmployees]),
      },
      {
        title: "Recruitment pipeline",
        items: Object.entries(data.recruitment.applicants.byStatus),
      },
      {
        title: "Leave request status",
        items: [
          ["Approved", data.leave.approved],
          ["Rejected", data.leave.rejected],
        ],
      },
    ];
  } else if (data.kind === "recruitment") {
    title = "Recruitment overview";
    metrics = [
      { label: "Open Vacancies", value: data.recruitment.vacancies.open, detail: `${data.recruitment.vacancies.total} total vacancies` },
      { label: "Applicants", value: data.recruitment.applicants.total, detail: data.recruitment.applicants.countingMethod },
      ...Object.entries(data.recruitment.applicants.byStatus).map(([status, value]) => ({
        label: status,
        value,
        detail: "Applications in this status",
      })),
    ];
    panels = [
      {
        title: "Vacancies by status",
        items: Object.entries(data.recruitment.vacancies.byStatus),
      },
    ];
  } else if (data.kind === "personal" && data.employee) {
    subtitle = [data.employee.position, data.employee.department].filter(Boolean).join(" · ") || subtitle;
    metrics = [
      { label: "Pending Leave Requests", value: data.leave.pending, detail: `${data.leave.total} requests in the selected period` },
      { label: "Attendance Records", value: data.attendance.records, detail: `${data.attendance.from} to ${data.attendance.to}` },
      { label: "Present Days", value: data.attendance.present, detail: "Recorded as present" },
      { label: "Active Goals", value: data.performance.activeGoals, detail: `${data.performance.completedGoals} completed goals` },
    ];
    panels = [
      {
        title: "Leave requests",
        items: [
          ["Approved", data.leave.approved],
          ["Rejected", data.leave.rejected],
        ],
      },
      {
        title: "Performance",
        items: [
          ["Total goals", data.performance.totalGoals],
          ["Completed goals", data.performance.completedGoals],
          ["Evaluations", data.performance.evaluations],
        ],
      },
    ];
  } else {
    return (
      <EmptyDashboard
        activeRole={activeRole}
        displayName={data.employee?.fullName ?? displayName}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div className="dashboard-page">
      <header className="dashboard-page-heading">
        <div>
          <p className="dashboard-eyebrow">HRMS WORKSPACE · LIVE DATA</p>
          <h1>{title}</h1>
          <p className="dashboard-subtitle">{subtitle}</p>
        </div>
      </header>
      {activeRole === "Employee" && <EmployeeQuickLinks onNavigate={onNavigate} />}
      <div className="dashboard-date">{today}</div>
      <section aria-label="Key metrics" className="dashboard-metrics">
        {metrics.map((metric) => <MetricCard key={metric.label} {...metric} />)}
      </section>
      <div className="dashboard-lower-grid">
        {panels.map((panel) => <InformationPanel key={panel.title} {...panel} />)}
      </div>
    </div>
  );
}

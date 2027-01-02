import { canManageEmployeeWorkspace, hasRole } from "../roleAccess.js";
import { ATTENDANCE_ENABLED } from "../featureFlags.js";

const primaryLinks = [
  ["Dashboard", "dashboard"],
  ["Employee", "employee"],
  ["Leave", "leave"],
  ["Performance", "performance"],
  ["Training", "training"],
  ["Attendance", "attendance"],
  ["Recruitment", "recruitment"],
  ["Payroll", "payroll"],
  ["Reports", "reports"],
  ["AI Chatbot", "chatbot"],
  ["Settings", "settings"],
];

const employeeLinks = [
  ["Directory", "directory"],
  ["Departments", "departments"],
  ["Job Positions", "positions"],
];

const iconPaths = {
  dashboard: "M3 3h7v7H3z M14 3h7v4h-7z M14 11h7v10h-7z M3 14h7v7H3z",
  employee: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M23 11h-6",
  directory: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  departments: "M3 21h18 M5 21V7l8-4v18 M19 21V11l-6-4 M9 9v.01 M9 12v.01 M9 15v.01 M9 18v.01",
  positions: "M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M10 12v2h4v-2",
  leave: "M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
  performance: "M3 3v18h18 M7 14l4-4 4 3 6-7",
  attendance: "M12 8v4l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z",
  recruitment: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M19 8v6 M22 11h-6",
  payroll: "M2 5h20v14H2z M2 10h20 M6 15h3",
  reports: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h8",
  chatbot: "M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z",
  settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.6 2.8-.2-.1a1.7 1.7 0 0 0-1.9.3l-.1.1h-3.2l-.1-.2a1.7 1.7 0 0 0-1.6-1l-.2.1-2.8-1.6.1-.2a1.7 1.7 0 0 0-.3-1.9L8 15v-3l.2-.1a1.7 1.7 0 0 0 .3-1.9l-.1-.2L10 7l.2.1a1.7 1.7 0 0 0 1.9-.3l.1-.1h3.2l.1.2a1.7 1.7 0 0 0 1.9.3l.2-.1L20 8.7l-.1.2a1.7 1.7 0 0 0 .3 1.9l.1.1v3z",
};

function NavIcon({ name }) {
  return (
    <svg
      aria-hidden="true"
      className="nav-icon"
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d={iconPaths[name]}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

export default function Sidebar({ activeView, onNavigate, profile }) {
  const roles = profile?.roles ?? [];
  const canManageEmployees = canManageEmployeeWorkspace(roles);
  const isEmployee = hasRole(roles, "Employee");
  const displayName = profile?.fullName || "Employee";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <aside className="sidebar">
      <a className="brand" href="#" onClick={() => onNavigate("dashboard")}>
        HRMS<span>.</span>
      </a>

      <nav aria-label="Main navigation" className="sidebar-nav">
        <button
          className={`nav-link ${activeView === "dashboard" ? "is-current" : ""}`}
          onClick={() => onNavigate("dashboard")}
          type="button"
        >
          <NavIcon name="dashboard" />
          <span>Dashboard</span>
        </button>

        {canManageEmployees && (
          <div className="nav-group">
            <button
              aria-expanded={activeView === "departments" || activeView === "positions"}
              className={`nav-link ${activeView === "departments" || activeView === "positions" || activeView === "directory" ? "is-current" : ""}`}
              onClick={() => onNavigate("departments")}
              type="button"
            >
              <NavIcon name="employee" />
              <span>Employee</span>
            </button>
            <div className="subnav">
              {employeeLinks.map(([label, view]) => (
                <button
                  aria-current={activeView === view ? "page" : undefined}
                  className={`subnav-link ${activeView === view ? "is-current" : ""}`}
                  key={view}
                  onClick={() => onNavigate(view)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {primaryLinks.slice(2).filter(([, view]) => (
          (ATTENDANCE_ENABLED || view !== "attendance")
          && !(isEmployee && (view === "reports" || view === "recruitment"))
        )).map(([label, view]) => (
          <button
            className={`nav-link ${activeView === view || (view === "training" && activeView.startsWith("training-")) ? "is-current" : ""}`}
            key={view}
            onClick={() => onNavigate(view)}
            type="button"
          >
            <NavIcon name={view} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-profile">
        <div aria-hidden="true" className="avatar">{initials || "E"}</div>
        <div className="profile-copy">
          <strong>{displayName}</strong>
          <span>{profile?.email || "HRMS account"}</span>
        </div>
        <button aria-label="Open profile menu" className="profile-menu" type="button">
          ···
        </button>
      </div>
    </aside>
  );
}

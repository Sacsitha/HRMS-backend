import { useMemo, useState } from "react";
import Dashboard from "./components/Dashboard.jsx";
import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import Sidebar from "./components/Sidebar.jsx";
import { initialDepartments, initialPositions } from "./data.js";

const pageLabels = {
  dashboard: "Dashboard",
  directory: "Employee directory",
  leave: "Leave management",
  performance: "Performance",
  attendance: "Attendance",
  recruitment: "Recruitment",
  payroll: "Payroll",
  reports: "Reports",
  chatbot: "AI Chatbot",
  settings: "Settings",
};

function PlaceholderPage({ name }) {
  return (
    <section className="placeholder panel">
      <div aria-hidden="true" className="placeholder-icon">✦</div>
      <p className="eyebrow">HRMS WORKSPACE</p>
      <h1>{name}</h1>
      <p>This area is ready for your team’s next HR workflow.</p>
      <span>Department and job position management are available in Employee.</span>
    </section>
  );
}

export default function App() {
  const [activeView, setActiveView] = useState("dashboard");
  const [activeRole, setActiveRole] = useState("HR Manager");
  const [departments, setDepartments] = useState(initialDepartments);
  const [positions, setPositions] = useState(initialPositions);

  const departmentItems = useMemo(() => departments, [departments]);
  const positionItems = useMemo(
    () =>
      positions.map((position) => ({
        ...position,
        departmentName: departments.find((department) => department.id === position.departmentId)?.name,
      })),
    [departments, positions],
  );

  function createDepartment(values) {
    setDepartments((current) => [
      ...current,
      { ...values, id: Date.now(), employees: 0 },
    ]);
  }

  function updateDepartment(id, values) {
    setDepartments((current) =>
      current.map((department) => department.id === id ? { ...department, ...values } : department),
    );
  }

  function createPosition(values) {
    setPositions((current) => [...current, { ...values, id: Date.now() }]);
  }

  function updatePosition(id, values) {
    setPositions((current) =>
      current.map((position) => position.id === id ? { ...position, ...values } : position),
    );
  }

  function changeRole(role) {
    setActiveRole(role);
    setActiveView("dashboard");
  }

  const managementPage =
    activeView === "departments" || activeView === "positions";

  return (
    <div className="app-shell">
      <Sidebar activeRole={activeRole} activeView={activeView} onNavigate={setActiveView} />
      <main className="main-content">
        <header className="mobile-header">
          <a className="brand" href="#" onClick={() => setActiveView("dashboard")}>HRMS<span>.</span></a>
          <span className="mobile-role">{activeRole}</span>
        </header>
        <div className="workspace">
          {activeView === "dashboard" ? (
            <Dashboard activeRole={activeRole} onRoleChange={changeRole} />
          ) : managementPage ? (
            <ManagementWorkspace
              departments={departments}
              entityLabel={activeView === "departments" ? "Department" : "Job Position"}
              items={activeView === "departments" ? departmentItems : positionItems}
              onCreate={activeView === "departments" ? createDepartment : createPosition}
              onUpdate={activeView === "departments" ? updateDepartment : updatePosition}
              type={activeView === "departments" ? "department" : "position"}
            />
          ) : (
            <PlaceholderPage name={pageLabels[activeView] ?? "HRMS workspace"} />
          )}
        </div>
      </main>
    </div>
  );
}

import { useMemo, useState } from "react";
import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import Sidebar from "./components/Sidebar.jsx";
import TrainingWorkspace from "./components/TrainingWorkspace.jsx";
import { initialCourses, initialDepartments, initialPositions } from "./data.js";

const pageLabels = {
  dashboard: "Dashboard",
  directory: "Employee directory",
  leave: "Leave management",
  performance: "Performance",
  training: "Training",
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
  const [activeView, setActiveView] = useState("departments");
  const [departments, setDepartments] = useState(initialDepartments);
  const [positions, setPositions] = useState(initialPositions);
  const [courses, setCourses] = useState(initialCourses);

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

  function enrollInCourse(id) {
    setCourses((current) =>
      current.map((course) =>
        course.id === id && course.status === "available"
          ? { ...course, status: "enrolled", startDate: "To be scheduled", endDate: "—" }
          : course,
      ),
    );
  }

  const managementPage =
    activeView === "departments" || activeView === "positions";

  return (
    <div className="app-shell">
      <Sidebar activeView={activeView} onNavigate={setActiveView} />
      <main className="main-content">
        <header className="mobile-header">
          <a className="brand" href="#" onClick={() => setActiveView("dashboard")}>HRMS<span>.</span></a>
          <div className="mobile-nav-actions">
            <button className="mobile-nav-button" onClick={() => setActiveView(activeView === "positions" ? "departments" : "positions")} type="button">
              {activeView === "positions" ? "Departments" : "Job positions"}
            </button>
            <button className="mobile-nav-button" onClick={() => setActiveView("training")} type="button">
              Training
            </button>
          </div>
        </header>
        <div className="workspace">
          {managementPage ? (
            <ManagementWorkspace
              departments={departments}
              entityLabel={activeView === "departments" ? "Department" : "Job Position"}
              items={activeView === "departments" ? departmentItems : positionItems}
              onCreate={activeView === "departments" ? createDepartment : createPosition}
              onUpdate={activeView === "departments" ? updateDepartment : updatePosition}
              type={activeView === "departments" ? "department" : "position"}
            />
          ) : activeView === "training" ? (
            <TrainingWorkspace courses={courses} onEnroll={enrollInCourse} />
          ) : (
            <PlaceholderPage name={pageLabels[activeView] ?? "HRMS workspace"} />
          )}
        </div>
      </main>
    </div>
  );
}

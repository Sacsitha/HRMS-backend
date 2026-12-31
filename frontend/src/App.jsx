import { useMemo, useState } from "react";
import EnrollCourseWorkspace from "./components/EnrollCourseWorkspace.jsx";
import EmployeeSettings from "./components/EmployeeSettings.jsx";
import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import ReportsWorkspace from "./components/ReportsWorkspace.jsx";
import Sidebar from "./components/Sidebar.jsx";
import TrainingEnrollmentConfirmation from "./components/TrainingEnrollmentConfirmation.jsx";
import TrainingWorkspace from "./components/TrainingWorkspace.jsx";
import { initialCourses, initialDepartments, initialPositions } from "./data.js";

function formatCourseDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
  });
}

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
  const [enrollmentCourseId, setEnrollmentCourseId] = useState(null);
  const [enrollmentConfirmation, setEnrollmentConfirmation] = useState(null);
  const [generatedReports, setGeneratedReports] = useState([]);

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

  function openCourseEnrollment(id) {
    setEnrollmentCourseId(id);
    setActiveView("training-enroll");
  }

  function enrollInCourse(id, { startDate, endDate, mode, comments }) {
    const courseToEnroll = courses.find(
      (course) => course.id === id && course.status === "available",
    );
    if (!courseToEnroll) {
      return false;
    }

    const enrolledCourse = {
      ...courseToEnroll,
      status: "enrolled",
      startDate: startDate ? formatCourseDate(startDate) : "To be scheduled",
      endDate: endDate ? formatCourseDate(endDate) : "—",
      enrollmentStartDate: startDate,
      enrollmentEndDate: endDate,
      enrollmentComments: comments,
      mode,
      progress: 0,
    };

    setCourses((current) =>
      current.map((course) =>
        course.id === id && course.status === "available"
          ? enrolledCourse
          : course,
      ),
    );
    setEnrollmentConfirmation(enrolledCourse);
    setActiveView("training-confirmation");
    setEnrollmentCourseId(null);
    return true;
  }

  function recordGeneratedReport(report) {
    setGeneratedReports((current) => [report, ...current]);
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
            <TrainingWorkspace courses={courses} onEnroll={openCourseEnrollment} />
          ) : activeView === "training-enroll" ? (
            <EnrollCourseWorkspace
              courses={courses.filter((course) => course.status === "available")}
              initialCourseId={enrollmentCourseId}
              onCancel={() => setActiveView("training")}
              onEnroll={enrollInCourse}
            />
          ) : activeView === "training-confirmation" && enrollmentConfirmation ? (
            <TrainingEnrollmentConfirmation
              course={enrollmentConfirmation}
              onNavigateToTrainings={() => setActiveView("training")}
            />
          ) : activeView === "reports" ? (
            <ReportsWorkspace
              onGenerate={recordGeneratedReport}
              reports={generatedReports}
            />
          ) : activeView === "settings" ? (
            <EmployeeSettings />
          ) : (
            <PlaceholderPage name={pageLabels[activeView] ?? "HRMS workspace"} />
          )}
        </div>
      </main>
    </div>
  );
}

import { useMemo, useState } from "react";
import InterviewScheduleFormWorkspace from "./components/InterviewScheduleFormWorkspace.jsx";
import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import InterviewSchedulingWorkspace from "./components/InterviewSchedulingWorkspace.jsx";
import ApplicantsWorkspace from "./components/ApplicantsWorkspace.jsx";
import RecruitmentWorkspace from "./components/RecruitmentWorkspace.jsx";
import VacancyFormWorkspace from "./components/VacancyFormWorkspace.jsx";
import Sidebar from "./components/Sidebar.jsx";
import {
  initialDepartments,
  initialInterviews,
  initialPositions,
  initialVacancies,
} from "./data.js";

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
  const [activeView, setActiveView] = useState("departments");
  const [departments, setDepartments] = useState(initialDepartments);
  const [positions, setPositions] = useState(initialPositions);
  const [vacancies, setVacancies] = useState(initialVacancies);
  const [selectedVacancy, setSelectedVacancy] = useState(null);
  const [interviews, setInterviews] = useState(initialInterviews);
  const [interviewSummary, setInterviewSummary] = useState({
    total: 28,
    upcoming: 8,
    completed: 3,
    cancelled: 1,
  });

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

  function createVacancy(values) {
    setVacancies((current) => [{ ...values, id: Date.now() }, ...current]);
  }

  function scheduleInterview(values) {
    setInterviews((current) => [{ ...values, id: Date.now() }, ...current]);
    setInterviewSummary((current) => ({
      ...current,
      total: current.total + 1,
      upcoming: current.upcoming + 1,
    }));
  }

  function updateInterviewStatus(id, status) {
    const existingInterview = interviews.find((interview) => interview.id === id);
    if (!existingInterview || existingInterview.status === status) return;

    setInterviews((current) =>
      current.map((interview) =>
        interview.id === id ? { ...interview, status } : interview,
      ),
    );
    setInterviewSummary((summary) => ({
      ...summary,
      upcoming: summary.upcoming + Number(status === "Upcoming") - Number(existingInterview.status === "Upcoming"),
      completed: summary.completed + Number(status === "Completed") - Number(existingInterview.status === "Completed"),
      cancelled: summary.cancelled + Number(status === "Cancelled") - Number(existingInterview.status === "Cancelled"),
    }));
  }

  const managementPage =
    activeView === "departments" || activeView === "positions";
  const navigationView =
    activeView === "vacancy-form" ||
    activeView === "applicants" ||
    activeView === "interviews" ||
    activeView === "interview-form"
      ? "recruitment"
      : activeView;

  return (
    <div className="app-shell">
      <Sidebar
        activeView={navigationView}
        onNavigate={setActiveView}
      />
      <main className="main-content">
        <header className="mobile-header">
          <a className="brand" href="#" onClick={() => setActiveView("dashboard")}>HRMS<span>.</span></a>
          <label className="sr-only" htmlFor="mobile-navigation">Navigate to</label>
          <select
            className="mobile-nav-select"
            id="mobile-navigation"
            onChange={(event) => setActiveView(event.target.value)}
            value={navigationView}
          >
            {Object.entries(pageLabels).map(([view, label]) => (
              <option key={view} value={view}>{label}</option>
            ))}
            <option value="departments">Departments</option>
            <option value="positions">Job Positions</option>
          </select>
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
          ) : activeView === "vacancy-form" ? (
            <VacancyFormWorkspace
              onCancel={() => setActiveView("recruitment")}
              onCreate={(values) => {
                createVacancy(values);
                setActiveView("recruitment");
              }}
            />
          ) : activeView === "applicants" && selectedVacancy ? (
            <ApplicantsWorkspace
              onBack={() => setActiveView("recruitment")}
              onPostVacancy={() => setActiveView("vacancy-form")}
              vacancy={selectedVacancy}
            />
          ) : activeView === "interviews" ? (
            <InterviewSchedulingWorkspace
              interviews={interviews}
              onBack={() => setActiveView("recruitment")}
              onOpenSchedule={() => setActiveView("interview-form")}
              onUpdateStatus={updateInterviewStatus}
              summary={interviewSummary}
              vacancies={vacancies}
            />
          ) : activeView === "interview-form" ? (
            <InterviewScheduleFormWorkspace
              interviews={interviews}
              onCancel={() => setActiveView("interviews")}
              onSchedule={(values) => {
                scheduleInterview(values);
                setActiveView("interviews");
              }}
              vacancies={vacancies}
            />
          ) : activeView === "recruitment" ? (
            <RecruitmentWorkspace
              onOpenInterviews={() => setActiveView("interviews")}
              onPostVacancy={() => setActiveView("vacancy-form")}
              onViewApplicants={(vacancy) => {
                setSelectedVacancy(vacancy);
                setActiveView("applicants");
              }}
              vacancies={vacancies}
            />
          ) : (
            <PlaceholderPage name={pageLabels[activeView] ?? "HRMS workspace"} />
          )}
        </div>
      </main>
    </div>
  );
}

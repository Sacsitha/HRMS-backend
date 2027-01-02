import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "./api.js";
import { ATTENDANCE_ENABLED } from "./featureFlags.js";
import AttendanceWorkspace from "./components/AttendanceWorkspace.jsx";
import AuthWorkspace from "./components/AuthWorkspace.jsx";
import EnrollCourseWorkspace from "./components/EnrollCourseWorkspace.jsx";
import EmployeeSettings from "./components/EmployeeSettings.jsx";
import LeaveWorkspace from "./components/LeaveWorkspace.jsx";
import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import ReportsWorkspace from "./components/ReportsWorkspace.jsx";
import Sidebar from "./components/Sidebar.jsx";
import TrainingEnrollmentConfirmation from "./components/TrainingEnrollmentConfirmation.jsx";
import TrainingWorkspace from "./components/TrainingWorkspace.jsx";
import { getRoleSafeView } from "./roleAccess.js";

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

function PlaceholderPage({ name, description }) {
  return (
    <section className="placeholder panel">
      <div aria-hidden="true" className="placeholder-icon">✦</div>
      <p className="eyebrow">HRMS WORKSPACE</p>
      <h1>{name}</h1>
      <p>{description || "This area is not available from the current HRMS API."}</p>
    </section>
  );
}

function DashboardWorkspace() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/dashboard/summary", { signal: controller.signal })
      .then((response) => {
        if (!response.data || typeof response.data !== "object") {
          throw new Error("The HRMS API returned an unexpected dashboard response.");
        }
        setSummary(response.data);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const metrics = summary
    ? [
        ["Total employees", summary.headcount?.totalEmployees ?? "—"],
        ["Pending leave requests", summary.leave?.pending ?? "—"],
        ["Open vacancies", summary.recruitment?.vacancies?.open ?? "—"],
        ["Applicants", summary.recruitment?.applicants?.total ?? "—"],
      ]
    : [];

  return (
    <section className="placeholder panel">
      <div aria-hidden="true" className="placeholder-icon">✦</div>
      <p className="eyebrow">HRMS WORKSPACE</p>
      <h1>Dashboard</h1>
      <p>Organization summary from your HRMS account.</p>
      {loading && <span>Loading dashboard data…</span>}
      {error && <p className="api-page-error" role="alert">{error}</p>}
      {summary && (
        <div className="dashboard-summary-grid">
          {metrics.map(([label, value]) => (
            <div className="dashboard-summary-item" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}
      {summary?.headcount?.activeEmployees?.available === false && (
        <span>Active employee totals aren’t available from the current HRMS data model.</span>
      )}
    </section>
  );
}

function EmployeeDirectoryWorkspace() {
  const [employees, setEmployees] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const parameters = new URLSearchParams({ page: String(page), limit: "20" });
    if (query.trim()) parameters.set("search", query.trim());
    setLoading(true);
    setError("");

    apiRequest(`/api/employees?${parameters}`, { signal: controller.signal })
      .then((response) => {
        if (!Array.isArray(response.employees) || !response.pagination) {
          throw new Error("The HRMS API returned an unexpected employee list.");
        }
        setEmployees(response.employees);
        setPagination(response.pagination);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setError(requestError.message);
          setEmployees([]);
          setPagination(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, query, retry]);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="breadcrumbs">Employee <span>/</span> Directory</div>
          <h1>Employee Directory</h1>
          <p className="page-description">Employee records from the HRMS API.</p>
        </div>
      </div>
      {error && (
        <div className="api-page-error" role="alert">
          {error}{" "}
          <button className="text-button" onClick={() => setRetry((current) => current + 1)} type="button">
            Retry
          </button>
        </div>
      )}
      <section aria-label="Employee directory" className="panel list-panel">
        <div className="table-tools">
          <label className="search-field">
            <input
              aria-label="Search employees"
              onChange={(event) => { setPage(1); setQuery(event.target.value); }}
              placeholder="Search employees"
              value={query}
            />
          </label>
          <span className="result-summary">
            {loading ? "Loading employees…" : `${pagination?.total ?? 0} employees`}
          </span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Employee ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Department</th>
                <th>Job position</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((employee) => (
                <tr key={employee.employeeId}>
                  <td>{employee.employeeId}</td>
                  <td className="name-cell">{employee.fullName || "—"}</td>
                  <td>{employee.email || "—"}</td>
                  <td>{employee.department?.name || "—"}</td>
                  <td>{employee.position?.name || "—"}</td>
                  <td>{employee.isActive ? "Active" : "Inactive"}</td>
                </tr>
              ))}
              {!loading && !error && !employees.length && (
                <tr><td className="empty-state" colSpan="6">No employees found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="table-footer">
          <span>
            Page {pagination?.page ?? page} of {pagination?.totalPages ?? 0}
          </span>
          <div className="pagination">
            <button disabled={loading || page <= 1} onClick={() => setPage((current) => current - 1)} type="button">Previous</button>
            <span>{page}</span>
            <button disabled={loading || !pagination || page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)} type="button">Next</button>
          </div>
        </div>
      </section>
    </>
  );
}

function PerformanceWorkspace() {
  const [goals, setGoals] = useState([]);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    async function loadGoals() {
      try {
        const profileResponse = await apiRequest("/api/employees/me", { signal: controller.signal });
        const employeeId = profileResponse.employee?.employeeId;
        if (!employeeId) throw new Error("The HRMS API did not return your employee ID.");
        const response = await apiRequest(
          `/api/v1/performance-goals/employee/${employeeId}?page=1&limit=50`,
          { signal: controller.signal },
        );
        if (!Array.isArray(response.data?.items)) {
          throw new Error("The HRMS API returned an unexpected performance-goals response.");
        }
        setGoals(response.data.items);
        setSummary(response.data.summary);
      } catch (requestError) {
        if (requestError.name !== "AbortError") setError(requestError.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadGoals();
    return () => controller.abort();
  }, []);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="breadcrumbs">Employee <span>/</span> Performance</div>
          <h1>Performance</h1>
          <p className="page-description">Your performance goals from the HRMS API.</p>
        </div>
      </div>
      {error && <p className="api-page-error" role="alert">{error}</p>}
      {loading && <p className="result-summary">Loading performance goals…</p>}
      {summary && (
        <div className="training-stats">
          <div className="training-stat"><span className="training-stat-label">Total goals</span><strong>{summary.totalGoals}</strong></div>
          <div className="training-stat"><span className="training-stat-label">Average progress</span><strong>{summary.averageProgress}%</strong></div>
          <div className="training-stat"><span className="training-stat-label">In progress</span><strong>{summary.statusCounts?.InProgress ?? 0}</strong></div>
        </div>
      )}
      <section aria-label="Performance goals" className="panel list-panel">
        <div className="table-scroll">
          <table>
            <thead><tr><th>Goal</th><th>Due date</th><th>Progress</th><th>Status</th></tr></thead>
            <tbody>
              {goals.map((goal) => (
                <tr key={goal.goalId}>
                  <td><strong>{goal.title}</strong>{goal.description && <div className="description-cell">{goal.description}</div>}</td>
                  <td>{String(goal.dueDate).slice(0, 10)}</td>
                  <td>{goal.progress}%</td>
                  <td>{goal.status}</td>
                </tr>
              ))}
              {!loading && !error && !goals.length && (
                <tr><td className="empty-state" colSpan="4">No performance goals are assigned.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export default function App() {
  const [activeView, setActiveView] = useState("dashboard");
  const [sessionStatus, setSessionStatus] = useState("checking");
  const [sessionProfile, setSessionProfile] = useState(null);
  const [sessionError, setSessionError] = useState("");
  const [sessionRetry, setSessionRetry] = useState(0);
  const [departments, setDepartments] = useState([]);
  const [positions, setPositions] = useState([]);
  const [managementLoading, setManagementLoading] = useState(false);
  const [managementError, setManagementError] = useState("");
  const [managementRefresh, setManagementRefresh] = useState(0);
  const [generatedReports, setGeneratedReports] = useState([]);
  const [trainingCourses, setTrainingCourses] = useState([]);
  const [trainingStep, setTrainingStep] = useState("list");
  const [trainingCourseId, setTrainingCourseId] = useState(null);
  const [trainingLoading, setTrainingLoading] = useState(false);
  const [trainingError, setTrainingError] = useState("");
  const [trainingReload, setTrainingReload] = useState(0);
  const requestedView = !ATTENDANCE_ENABLED && activeView === "attendance"
    ? "dashboard"
    : activeView;
  const safeActiveView = getRoleSafeView(requestedView, sessionProfile?.roles);
  const navigateToView = (view) => {
    if (!ATTENDANCE_ENABLED && view === "attendance") {
      setActiveView("dashboard");
      return;
    }
    setActiveView(getRoleSafeView(view, sessionProfile?.roles));
  };

  useEffect(() => {
    if (
      !ATTENDANCE_ENABLED
      && /\/attendance(?:\/.*)?\/?$/i.test(window.location.pathname)
    ) {
      const dashboardPath = window.location.pathname.replace(/\/attendance(?:\/.*)?\/?$/i, "/");
      window.history.replaceState(
        window.history.state,
        "",
        `${dashboardPath || "/"}${window.location.search}${window.location.hash}`,
      );
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setSessionStatus("checking");
    setSessionError("");
    apiRequest("/api/employees/me", { signal: controller.signal })
      .then((response) => {
        if (!response.employee) {
          throw new Error("The HRMS API did not return an employee profile.");
        }
        setSessionProfile(response.employee);
        setSessionStatus("authenticated");
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        setSessionProfile(null);
        setSessionError(error.message || "Unable to check your HRMS session.");
        setSessionStatus(error.status === 401 ? "anonymous" : "error");
      });
    return () => controller.abort();
  }, [sessionRetry]);

  const departmentItems = useMemo(() => departments, [departments]);
  const positionItems = useMemo(
    () =>
      positions.map((position) => ({
        ...position,
        departmentName: departments.find((department) => department.id === position.departmentId)?.name,
      })),
    [departments, positions],
  );

  const managementPage = safeActiveView === "departments" || safeActiveView === "positions";

  useEffect(() => {
    if (!managementPage || sessionStatus !== "authenticated") return undefined;
    const controller = new AbortController();
    setManagementLoading(true);
    setManagementError("");

    Promise.all([
      apiRequest("/api/departments", { signal: controller.signal }),
      apiRequest("/api/positions", { signal: controller.signal }),
    ])
      .then(([departmentResponse, positionResponse]) => {
        setDepartments((departmentResponse.departments || []).map((department) => ({
          id: department.departmentId,
          name: department.name,
          description: "",
          employees: department._count?.employees ?? 0,
        })));
        setPositions((positionResponse.positions || []).map((position) => ({
          id: position.positionId,
          name: position.name,
          departmentId: position.departmentId,
          departmentName: position.department?.name,
          description: "",
        })));
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setManagementError(error.message);
          setDepartments([]);
          setPositions([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setManagementLoading(false);
      });

    return () => controller.abort();
  }, [managementPage, managementRefresh, sessionStatus]);

  useEffect(() => {
    if (safeActiveView !== "training" || sessionStatus !== "authenticated") return undefined;
    const controller = new AbortController();
    setTrainingLoading(true);
    setTrainingError("");

    apiRequest("/api/training/courses", { signal: controller.signal })
      .then((response) => {
        if (!Array.isArray(response.courses)) {
          throw new Error("The HRMS API returned an unexpected training course list.");
        }
        setTrainingCourses(response.courses);
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setTrainingError(error.message || "Unable to load training courses.");
          setTrainingCourses([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTrainingLoading(false);
      });

    return () => controller.abort();
  }, [safeActiveView, sessionStatus, trainingReload]);

  async function confirmAuthenticated() {
    const response = await apiRequest("/api/employees/me");
    if (!response.employee) {
      throw new Error("Sign-in succeeded, but the HRMS API did not return an employee profile.");
    }
    setSessionProfile(response.employee);
    setSessionError("");
    setSessionStatus("authenticated");
  }

  function handleSignedOut() {
    setSessionProfile(null);
    setSessionStatus("anonymous");
    setActiveView("dashboard");
  }

  async function createDepartment(values) {
    await apiRequest("/api/departments", { method: "POST", body: { name: values.name } });
    setManagementRefresh((version) => version + 1);
  }

  async function updateDepartment(id, values) {
    await apiRequest(`/api/departments/${id}`, { method: "PATCH", body: { name: values.name } });
    setManagementRefresh((version) => version + 1);
  }

  async function createPosition(values) {
    await apiRequest("/api/positions", {
      method: "POST",
      body: { name: values.name, departmentId: values.departmentId },
    });
    setManagementRefresh((version) => version + 1);
  }

  async function updatePosition(id, values) {
    await apiRequest(`/api/positions/${id}`, { method: "PATCH", body: { name: values.name } });
    setManagementRefresh((version) => version + 1);
  }

  function recordGeneratedReport(report) {
    setGeneratedReports((current) => [report, ...current]);
  }

  function startTrainingEnrollment(courseId) {
    setTrainingCourseId(courseId);
    setTrainingStep("enroll");
  }

  async function enrollTrainingCourse(courseId, enrollment) {
    const course = trainingCourses.find(
      (item) => item.id === courseId && item.status === "available",
    );
    if (!course) return false;

    const response = await apiRequest(`/api/training/courses/${courseId}/enroll`, {
      method: "POST",
      body: enrollment,
    });
    if (!response.course || response.course.id !== courseId) {
      throw new Error("The HRMS API did not return the enrolled course.");
    }

    setTrainingCourses((current) =>
      current.map((item) => item.id === courseId ? response.course : item),
    );
    setTrainingCourseId(courseId);
    setTrainingStep("confirmation");
    return true;
  }

  const selectedTrainingCourse = trainingCourses.find(
    (course) => course.id === trainingCourseId,
  );
  const trainingContent = trainingStep === "enroll" ? (
    <EnrollCourseWorkspace
      courses={trainingCourses.filter((course) => course.status === "available")}
      initialCourseId={trainingCourseId}
      onCancel={() => setTrainingStep("list")}
      onEnroll={enrollTrainingCourse}
    />
  ) : trainingStep === "confirmation" && selectedTrainingCourse ? (
    <TrainingEnrollmentConfirmation
      course={selectedTrainingCourse}
      onNavigateToTrainings={() => setTrainingStep("list")}
    />
  ) : (
    <TrainingWorkspace courses={trainingCourses} onEnroll={startTrainingEnrollment} />
  );

  if (sessionStatus === "checking") {
    return (
      <section className="placeholder panel">
        <p className="eyebrow">HRMS ACCOUNT</p>
        <h1>Checking your session…</h1>
      </section>
    );
  }

  if (sessionStatus === "error") {
    return (
      <section className="placeholder panel">
        <p className="eyebrow">HRMS CONNECTION</p>
        <h1>Unable to connect</h1>
        <p className="api-page-error" role="alert">{sessionError}</p>
        <button
          className="button button-primary"
          onClick={() => setSessionRetry((attempt) => attempt + 1)}
          type="button"
        >
          Retry
        </button>
      </section>
    );
  }

  if (sessionStatus === "anonymous") {
    return <AuthWorkspace onAuthenticated={confirmAuthenticated} />;
  }

  return (
    <div className="app-shell">
      <Sidebar activeView={safeActiveView} onNavigate={navigateToView} profile={sessionProfile} />
      <main className="main-content">
        <header className="mobile-header">
          <a className="brand" href="#" onClick={() => setActiveView("dashboard")}>HRMS<span>.</span></a>
          <div className="mobile-nav-actions">
            <button className="mobile-nav-button" onClick={() => navigateToView(safeActiveView === "positions" ? "departments" : "positions")} type="button">
              {safeActiveView === "positions" ? "Departments" : "Job positions"}
            </button>
            <button className="mobile-nav-button" onClick={() => navigateToView("training")} type="button">
              Training
            </button>
          </div>
        </header>
        <div className="workspace">
          {managementPage ? (
            <ManagementWorkspace
              departments={departments}
              entityLabel={safeActiveView === "departments" ? "Department" : "Job Position"}
              items={safeActiveView === "departments" ? departmentItems : positionItems}
              onCreate={safeActiveView === "departments" ? createDepartment : createPosition}
              onUpdate={safeActiveView === "departments" ? updateDepartment : updatePosition}
              loading={managementLoading}
              error={managementError}
              onRetry={() => setManagementRefresh((version) => version + 1)}
              type={safeActiveView === "departments" ? "department" : "position"}
            />
          ) : safeActiveView === "training" ? (
            <>
              <div aria-live="polite" className="notice notice-info">
                <span aria-hidden="true" className="notice-mark">i</span>
                <div>
                  <strong>Training courses and enrollments</strong>
                  <span>Course data is loaded from HRMS, and enrollments are saved to your account.</span>
                </div>
              </div>
              {trainingLoading ? (
                <section className="panel placeholder">
                  <p>Loading training courses…</p>
                </section>
              ) : trainingError ? (
                <div className="notice notice-error" role="alert">
                  <span aria-hidden="true" className="notice-mark">!</span>
                  <div>
                    <strong>Unable to load training courses</strong>
                    <span>{trainingError}</span>
                    <button
                      className="text-button"
                      onClick={() => setTrainingReload((attempt) => attempt + 1)}
                      type="button"
                    >
                      Retry
                    </button>
                  </div>
                </div>
              ) : (
                trainingContent
              )}
            </>
          ) : safeActiveView === "reports" ? (
            <ReportsWorkspace
              onGenerate={recordGeneratedReport}
              reports={generatedReports}
            />
          ) : safeActiveView === "directory" ? (
            <EmployeeDirectoryWorkspace />
          ) : safeActiveView === "performance" ? (
            <PerformanceWorkspace />
          ) : safeActiveView === "leave" ? (
            <LeaveWorkspace />
          ) : ATTENDANCE_ENABLED && safeActiveView === "attendance" ? (
            <AttendanceWorkspace />
          ) : safeActiveView === "settings" ? (
            <EmployeeSettings onSignedOut={handleSignedOut} />
          ) : safeActiveView === "dashboard" ? (
            <DashboardWorkspace />
          ) : (
            <PlaceholderPage name={pageLabels[safeActiveView] ?? "HRMS workspace"} />
          )}
        </div>
      </main>
    </div>
  );
}

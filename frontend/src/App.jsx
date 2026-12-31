import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import PerformanceAccess from "./components/PerformanceAccess.jsx";
import ProfileMenu from "./components/ProfileMenu.jsx";
import Sidebar from "./components/Sidebar.jsx";
import { payrollViewForRoles } from "./payrollNavigation.js";
import { ApiError, organizationApi, performanceApi } from "./api.js";
import { initialDepartments, initialPositions } from "./data.js";

const pageLabels = {
  dashboard: "Dashboard",
  directory: "Employee directory",
  leave: "Leave management",
  performance: "Performance",
  "my-performance": "My Performance",
  "my-payslip": "My Payslip",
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
  const [managedDepartments, setManagedDepartments] = useState([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(false);
  const [departmentsError, setDepartmentsError] = useState("");
  const departmentLoadGeneration = useRef(0);
  const [userContext, setUserContext] = useState(null);
  const [profileError, setProfileError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const authRequestGeneration = useRef(0);
  const payrollNavigationTarget = payrollViewForRoles(userContext?.roles);

  const loadDepartments = useCallback(async ({ showLoading = true } = {}) => {
    const generation = departmentLoadGeneration.current + 1;
    departmentLoadGeneration.current = generation;
    if (showLoading) setDepartmentsLoading(true);
    setDepartmentsError("");
    try {
      const response = await organizationApi.getDepartments();
      if (generation === departmentLoadGeneration.current) {
        setManagedDepartments(response.departments.map((department) => ({
          id: department.departmentId,
          name: department.name,
          description: department.description ?? "",
          employees: department._count.employees,
        })));
      }
    } catch (error) {
      if (generation === departmentLoadGeneration.current) {
        setDepartmentsError(error.message);
      }
    } finally {
      if (showLoading && generation === departmentLoadGeneration.current) {
        setDepartmentsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (activeView !== "departments") return undefined;
    loadDepartments();
    return () => {
      departmentLoadGeneration.current += 1;
    };
  }, [activeView, loadDepartments]);

  useEffect(() => {
    let active = true;
    const requestGeneration = authRequestGeneration.current;
    performanceApi.getContext()
      .then((response) => {
        if (active && requestGeneration === authRequestGeneration.current) {
          setUserContext(response.data);
          setProfileError("");
        }
      })
      .catch((error) => {
        if (
          active
          && requestGeneration === authRequestGeneration.current
          && (!(error instanceof ApiError) || error.status !== 401)
        ) {
          setProfileError(error.message);
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (activeView === "payroll" && payrollNavigationTarget === "my-payslip") {
      setActiveView("my-payslip");
    }
  }, [activeView, payrollNavigationTarget]);

  async function handleSignOut() {
    authRequestGeneration.current += 1;
    setSigningOut(true);
    setSignOutError("");
    try {
      await performanceApi.logout();
      setUserContext(null);
      setProfileError("");
      setActiveView("performance");
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUserContext(null);
        setProfileError("");
        setActiveView("performance");
        return true;
      }
      const message = error instanceof ApiError && error.status >= 500
        ? "The HRMS server could not confirm sign out. Check the backend and try again."
        : error instanceof TypeError
          ? "Could not reach the HRMS server to confirm sign out. Check the connection and try again."
          : error.message || "Unable to sign out.";
      setSignOutError(message);
      return false;
    } finally {
      setSigningOut(false);
    }
  }

  const departmentItems = useMemo(() => managedDepartments, [managedDepartments]);
  const positionItems = useMemo(
    () =>
      positions.map((position) => ({
        ...position,
        departmentName: departments.find((department) => department.id === position.departmentId)?.name,
      })),
    [departments, positions],
  );

  async function createDepartment(values) {
    await organizationApi.createDepartment(values);
    await loadDepartments({ showLoading: false });
  }

  async function updateDepartment(id, values) {
    await organizationApi.updateDepartment(id, values);
    await loadDepartments({ showLoading: false });
  }

  function createPosition(values) {
    setPositions((current) => [...current, { ...values, id: Date.now() }]);
  }

  function updatePosition(id, values) {
    setPositions((current) =>
      current.map((position) => position.id === id ? { ...position, ...values } : position),
    );
  }

  const managementPage =
    activeView === "departments" || activeView === "positions";

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        profileError={profileError}
        onSignOut={handleSignOut}
        signOutError={signOutError}
        signingOut={signingOut}
        userContext={userContext}
      />
      <main className="main-content">
        <header className="mobile-header">
          <a className="brand" href="#" onClick={() => setActiveView("dashboard")}>HRMS<span>.</span></a>
          <label className="mobile-nav-picker">
            <span className="sr-only">Navigate to workspace</span>
            <select
              className="mobile-nav-button"
              onChange={(event) => setActiveView(
                event.target.value === "payroll" ? payrollNavigationTarget : event.target.value,
              )}
              value={activeView === "my-payslip" ? "payroll" : activeView}
            >
              {Object.entries(pageLabels)
                .filter(([view]) => view !== "my-payslip")
                .map(([view, label]) => (
                  <option key={view} value={view}>{label}</option>
                ))}
              <option value="departments">Departments</option>
              <option value="positions">Job Positions</option>
            </select>
          </label>
          <ProfileMenu
            compact
            onSignOut={handleSignOut}
            profileName={userContext?.employeeName || (profileError ? "Profile unavailable" : "Signed out")}
            profileRole={userContext
              ? userContext.roles?.join(" · ") || "No assigned role"
              : profileError ? "Unable to load role" : "Not signed in"}
            signOutError={signOutError}
            signingOut={signingOut}
            userContext={userContext}
          />
        </header>
        <div className={`workspace ${activeView === "payroll" || activeView === "my-payslip" ? "workspace-payroll" : ""}`}>
          {managementPage ? (
            <ManagementWorkspace
              departments={activeView === "departments" ? departmentItems : departments}
              loading={activeView === "departments" && departmentsLoading}
              loadError={activeView === "departments" ? departmentsError : ""}
              onRetry={loadDepartments}
              entityLabel={activeView === "departments" ? "Department" : "Job Position"}
              items={activeView === "departments" ? departmentItems : positionItems}
              onCreate={activeView === "departments" ? createDepartment : createPosition}
              onUpdate={activeView === "departments" ? updateDepartment : updatePosition}
              type={activeView === "departments" ? "department" : "position"}
            />
          ) : activeView === "performance" || activeView === "my-performance" || activeView === "payroll" || activeView === "my-payslip" ? (
            <PerformanceAccess
              activeView={activeView}
              initialContext={userContext}
              onContextChange={setUserContext}
              onNavigate={setActiveView}
            />
          ) : (
            <PlaceholderPage name={pageLabels[activeView] ?? "HRMS workspace"} />
          )}
        </div>
      </main>
    </div>
  );
}

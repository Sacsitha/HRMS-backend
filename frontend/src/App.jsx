import { useMemo, useState } from "react";
import AuthExperience from "./components/AuthExperience.jsx";
import Dashboard from "./components/Dashboard.jsx";
import EmployeeWorkspace from "./components/EmployeeWorkspace.jsx";
import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import Sidebar from "./components/Sidebar.jsx";
import { initialDepartments, initialEmployees, initialPositions } from "./data.js";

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
  const [authSession, setAuthSession] = useState(null);
  const [activeView, setActiveView] = useState("dashboard");
  const [activeRole, setActiveRole] = useState("HR Manager");
  const [departments, setDepartments] = useState(initialDepartments);
  const [employees, setEmployees] = useState(initialEmployees);
  const [employeeNotice, setEmployeeNotice] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [editReturnView, setEditReturnView] = useState("directory");
  const [positions, setPositions] = useState(initialPositions);

  function navigateToView(view) {
    setActiveView(view);
    window.scrollTo(0, 0);
  }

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

  function createEmployee(values) {
    const duplicateId = employees.some(
      (employee) => employee.id.toLowerCase() === values.employeeId.trim().toLowerCase(),
    );
    const duplicateEmail = employees.some(
      (employee) => employee.email.toLowerCase() === values.email.trim().toLowerCase(),
    );
    if (duplicateId || duplicateEmail) {
      return { error: duplicateId ? "An employee with this ID already exists." : "An employee with this email already exists." };
    }

    const newEmployee = {
      id: values.employeeId.trim(),
      fullName: values.fullName.trim(),
      email: values.email.trim().toLowerCase(),
      phone: values.phone.trim(),
      departmentId: values.departmentId,
      jobTitle: values.jobTitle.trim(),
      joined: values.joined,
      status: values.status,
    };
    setEmployees((current) => [...current, newEmployee]);
    setEmployeeNotice(`${newEmployee.fullName} was added to the employee directory.`);
    return undefined;
  }

  function updateEmployee(id, values) {
    const duplicateEmail = employees.some(
      (employee) => employee.id !== id && employee.email.toLowerCase() === values.email.trim().toLowerCase(),
    );
    if (duplicateEmail) {
      return { error: "Another employee already uses this email address." };
    }

    setEmployees((current) =>
      current.map((employee) => employee.id === id
        ? {
            ...employee,
            fullName: values.fullName.trim(),
            email: values.email.trim().toLowerCase(),
            phone: values.phone.trim(),
            departmentId: values.departmentId,
            jobTitle: values.jobTitle.trim(),
            joined: values.joined,
            status: values.status,
          }
        : employee),
    );
    setEmployeeNotice("Employee directory details were updated.");
    return undefined;
  }

  function beginEditEmployee(id, returnView = "directory") {
    setSelectedEmployeeId(id);
    setEditReturnView(returnView);
    setEmployeeNotice("");
    navigateToView("editEmployee");
  }

  function beginViewEmployee(id) {
    setSelectedEmployeeId(id);
    setEmployeeNotice("");
    navigateToView("viewEmployee");
  }

  function changeRole(role) {
    setActiveRole(role);
    navigateToView("dashboard");
  }

  const managementPage =
    activeView === "departments" || activeView === "positions";
  const employeePage = ["directory", "addEmployee", "editEmployee", "viewEmployee"].includes(activeView);

  if (!authSession) {
    return <AuthExperience onAuthenticated={setAuthSession} />;
  }

  return (
    <div className="app-shell">
      <Sidebar activeRole={activeRole} activeView={activeView} onNavigate={navigateToView} />
      <main className="main-content">
        <header className="mobile-header">
          <a className="brand" href="#" onClick={() => navigateToView("dashboard")}>HRMS<span>.</span></a>
          <span className="mobile-role">{activeRole}</span>
        </header>
        <div className="workspace">
          {activeView === "dashboard" ? (
            <Dashboard activeRole={activeRole} onRoleChange={changeRole} />
          ) : employeePage ? (
            <EmployeeWorkspace
              activeRole={activeRole}
              activeView={activeView}
              departments={departments}
              editReturnView={editReturnView}
              employees={employees}
              notice={["directory", "viewEmployee"].includes(activeView) ? employeeNotice : ""}
              onCreate={createEmployee}
              onEdit={beginEditEmployee}
              onNavigate={navigateToView}
              onUpdate={updateEmployee}
              onView={beginViewEmployee}
              positions={positions}
              selectedEmployeeId={selectedEmployeeId}
            />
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

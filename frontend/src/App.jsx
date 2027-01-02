
import { useMemo, useState } from "react";
import AttendanceWorkspace from "./components/AttendanceWorkspace.jsx";
import LeaveWorkspace from "./components/LeaveWorkspace.jsx";

import { useEffect, useState } from "react";
import { apiRequest, downloadEmployeeDocument, uploadEmployeeDocument } from "./api/client.js";
import AuthExperience from "./components/AuthExperience.jsx";
import Dashboard from "./components/Dashboard.jsx";
import EmployeeWorkspace from "./components/EmployeeWorkspace.jsx";

import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import PerformanceAccess from "./components/PerformanceAccess.jsx";
import ProfileMenu from "./components/ProfileMenu.jsx";
import Sidebar from "./components/Sidebar.jsx";
import { payrollViewForRoles } from "./payrollNavigation.js";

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

function uiRoleFromUser(user) {
  const roleNames = Array.isArray(user.roles) ? user.roles : [];
  if (roleNames.includes("System Admin")) return "System Administrator";
  return roleNames.find((role) => [
    "HR Manager",
    "HR Officer",
    "Department Manager",
    "Employee",
    "Recruiter",
    "CEO",
    "Payroll Officer",
    "Training Coordinator",
  ].includes(role)) ?? "Employee";
}

function mapDepartment(department) {
  return {
    id: department.departmentId,
    name: department.name,
    description: department.description ?? "",
    employees: department._count?.employees ?? 0,
    positionCount: department._count?.positions ?? 0,
    vacancyCount: department._count?.vacancies ?? 0,
  };
}

function mapPosition(position) {
  return {
    id: position.positionId,
    name: position.name,
    description: position.description ?? "",
    departmentId: position.departmentId,
    departmentName: position.department?.name ?? "",
    employees: position._count?.employees ?? 0,
    vacancies: position._count?.vacancies ?? 0,
  };
}

function formatEmployeeId(employeeId) {
  return `EMP-${String(employeeId).padStart(3, "0")}`;
}

function mapEmployee(employee) {
  const currentEmployment = employee.employmentRecords?.[0] ?? null;
  return {
    id: formatEmployeeId(employee.employeeId),
    employeeId: employee.employeeId,
    fullName: employee.fullName ?? "",
    email: employee.email ?? "",
    phone: employee.phone ?? "",
    departmentId: employee.department?.departmentId ?? employee.departmentId ?? null,
    departmentName: employee.department?.name ?? "",
    jobTitle: employee.position?.name ?? employee.positionName ?? "",
    positionId: employee.position?.positionId ?? employee.positionId ?? null,
    joined: currentEmployment?.startDate?.slice(0, 10) ?? "",
    status: employee.isActive ? "Active" : "Inactive",
    currentEmployment,
  };
}

async function loadEmployeeDirectory(token) {
  const firstPage = await apiRequest("/api/employees?page=1&limit=100", { token });
  const remainingPages = Array.from(
    { length: Math.max(0, firstPage.pagination.totalPages - 1) },
    (_, index) => index + 2,
  );
  const otherPages = await Promise.all(remainingPages.map((page) =>
    apiRequest(`/api/employees?page=${page}&limit=100`, { token }),
  ));
  return [firstPage, ...otherPages].flatMap((page) => page.employees.map(mapEmployee));
}

function employeePayload(values, existingEmployee) {
  const contact = {
    fullName: values.emergencyName,
    relationship: values.relationship ?? values.emergencyRelationship,
    phone: values.emergencyPhone,
    email: values.emergencyEmail || null,
    address: values.emergencyAddress,
    city: values.emergencyCity,
    alternativePhone: values.emergencyAlternativePhone || null,
  };
  if (existingEmployee?.emergencyContact?.contactId) {
    contact.contactId = existingEmployee.emergencyContact.contactId;
  }
  return {
    fullName: values.fullName,
    email: values.email ?? values.workEmail,
    phone: values.phone ?? values.mobileNumber,
    dateOfBirth: values.dateOfBirth,
    gender: values.gender,
    nationalId: values.nationalId,
    nationality: values.nationality,
    maritalStatus: values.maritalStatus,
    personalEmail: values.personalEmail || null,
    residentialAddress: values.address ?? values.residentialAddress,
    city: values.city,
    country: values.country,
    postalCode: values.zipCode ?? values.postalCode,
    alternativePhone: values.employeeAlternativePhone || null,
    departmentId: Number(values.departmentId),
    positionId: Number(values.positionId) || null,
    startDate: values.startDate ?? values.dateJoined,
    employmentType: values.employeeType ?? values.employmentType,
    managerName: values.manager ?? values.reportingManager,
    workLocation: values.workLocation || null,
    companyName: values.company ?? values.companyName ?? null,
    emergencyContact: contact,
  };
}

export default function App() {
  const [authSession, setAuthSession] = useState(null);
  const [authUser, setAuthUser] = useState(null);
  const [activeView, setActiveView] = useState("dashboard");
  const [performanceContext, setPerformanceContext] = useState(null);
  const [activeRole, setActiveRole] = useState("Employee");
  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [employeeNotice, setEmployeeNotice] = useState("");
  const [employeeNoticeIsError, setEmployeeNoticeIsError] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [editReturnView, setEditReturnView] = useState("directory");
  const [positions, setPositions] = useState([]);
  const [dashboardSummary, setDashboardSummary] = useState(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");
  const [reloadWorkspace, setReloadWorkspace] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const payrollNavigationTarget = payrollViewForRoles(performanceContext?.roles ?? authUser?.roles);

  useEffect(() => {
    // Restore cookie-backed sessions on first render; the API client sends the session cookie automatically.
    let active = true;
    apiRequest("/api/auth/me")
      .then((user) => {
        if (active) setAuthSession({ token: null, user });
      })
      .catch((error) => {
        if (active && error.status !== 401) {
          setWorkspaceError(error.message);
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!authSession) return undefined;
    // Ignore late responses if the user signs out or the workspace effect is replaced.
    let active = true;

    async function loadWorkspace() {
      setWorkspaceLoading(true);
      setWorkspaceError("");
      try {
        const user = authSession.user
          ?? await apiRequest("/api/auth/me", { token: authSession.token });
        const roles = Array.isArray(user.roles) ? user.roles : [];
        const role = uiRoleFromUser(user);
        // These checks control UI visibility only; the backend remains the authorization boundary.
        const hasDirectoryAccess = roles.some((name) =>
          ["System Admin", "HR Manager", "HR Officer", "Department Manager"].includes(name),
        );
        const canViewDashboard = roles.some((name) =>
          ["System Admin", "HR Manager", "HR Officer", "CEO", "Recruiter", "Department Manager", "Employee"].includes(name),
        );
        const [departmentResponse, positionResponse, employeeRows, summaryResponse] = await Promise.all([
          hasDirectoryAccess ? apiRequest("/api/departments", { token: authSession.token }) : Promise.resolve({ departments: [] }),
          hasDirectoryAccess ? apiRequest("/api/positions", { token: authSession.token }) : Promise.resolve({ positions: [] }),
          hasDirectoryAccess ? loadEmployeeDirectory(authSession.token) : Promise.resolve([]),
          canViewDashboard ? apiRequest("/api/v1/dashboard/summary", { token: authSession.token }) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (roles.length === 0) {
          throw new Error("Your account has no assigned HRMS role. Contact an administrator.");
        }
        setAuthUser(user);
        setActiveRole(role);
        setDepartments(departmentResponse.departments.map(mapDepartment));
        setPositions(positionResponse.positions.map(mapPosition));
        setEmployees(employeeRows);
        setDashboardSummary(summaryResponse?.data ?? null);
      } catch (error) {
        if (active) setWorkspaceError(error instanceof Error ? error.message : "Unable to load the HRMS workspace.");
      } finally {
        if (active) setWorkspaceLoading(false);
      }
    }

    loadWorkspace();
    return () => { active = false; };
  }, [authSession, reloadWorkspace]);

  function navigateToView(view) {
    setActiveView(view);
    window.scrollTo(0, 0);
  }

  async function createDepartment(values) {
    try {
      const result = await apiRequest("/api/departments", {
        method: "POST",
        token: authSession.token,
        body: values,
      });
      setDepartments((current) => [...current, mapDepartment(result.department)]);
    } catch (error) {
      return { error: error.message };
    }
  }

  async function updateDepartment(id, values) {
    try {
      const result = await apiRequest(`/api/departments/${id}`, {
        method: "PATCH",
        token: authSession.token,
        body: values,
      });
      setDepartments((current) => current.map((department) =>
        department.id === id ? mapDepartment(result.department) : department,
      ));
    } catch (error) {
      return { error: error.message };
    }
  }

  async function deleteDepartment(id, reason) {
    try {
      await apiRequest(`/api/departments/${id}`, {
        method: "DELETE",
        token: authSession.token,
        body: { reason },
      });
      setDepartments((current) => current.filter((department) => department.id !== id));
      setPositions((current) => current.filter((position) => position.departmentId !== id));
    } catch (error) {
      return { error: error.message };
    }
  }

  async function createPosition(values) {
    try {
      const result = await apiRequest("/api/positions", {
        method: "POST",
        token: authSession.token,
        body: values,
      });
      setPositions((current) => [...current, mapPosition(result.position)]);
    } catch (error) {
      return { error: error.message };
    }
  }

  async function updatePosition(id, values) {
    try {
      const result = await apiRequest(`/api/positions/${id}`, {
        method: "PATCH",
        token: authSession.token,
        body: values,
      });
      setPositions((current) => current.map((position) =>
        position.id === id ? mapPosition(result.position) : position,
      ));
    } catch (error) {
      return { error: error.message };
    }
  }

  async function deletePosition(id, reason) {
    try {
      await apiRequest(`/api/positions/${id}`, {
        method: "DELETE",
        token: authSession.token,
        body: { reason },
      });
      setPositions((current) => current.filter((position) => position.id !== id));
    } catch (error) {
      return { error: error.message };
    }
  }

  async function createEmployee(values) {
    let newEmployee;
    try {
      const result = await apiRequest("/api/employees", {
        method: "POST",
        token: authSession.token,
        body: employeePayload(values),
      });
      const employeeId = result.employee.employeeId;
      const position = positions.find((item) => item.id === Number(values.positionId));
      newEmployee = {
        ...result.employee,
        id: formatEmployeeId(employeeId),
        employeeId,
        departmentId: Number(values.departmentId),
        jobTitle: position?.name ?? "",
        positionId: position?.id ?? null,
        joined: values.startDate,
        status: "Active",
      };
      setEmployees((current) => [...current, newEmployee]);
    } catch (error) {
      return { error: error.message };
    }

    const uploadResults = await Promise.allSettled(
      Object.values(values.documents ?? {})
        .filter(Boolean)
        .map((file) => uploadEmployeeDocument(newEmployee.employeeId, file, authSession.token)),
    );
    const failedUploads = uploadResults.filter((result) => result.status === "rejected").length;
    const notice = failedUploads
      ? `${newEmployee.fullName} was created and a setup link was sent to ${newEmployee.email}, but ${failedUploads} document${failedUploads === 1 ? "" : "s"} could not be uploaded. Open the employee profile to retry.`
      : `${newEmployee.fullName} was created. A password setup link was sent to ${newEmployee.email}.`;
    setEmployeeNotice(notice);
    setEmployeeNoticeIsError(failedUploads > 0);
  }

  async function updateEmployee(id, values) {
    const employee = employees.find((item) => item.id === id);
    if (!employee) return { error: "Employee record not found." };
    const documentChanges = values.documents ?? [];
    const payload = employeePayload(values, employee);
    try {
      await apiRequest(`/api/employees/${employee.employeeId}/profile-details`, {
        method: "PATCH",
        token: authSession.token,
        body: payload,
      });
      for (const document of documentChanges) {
        if (!document.file) continue;
        await uploadEmployeeDocument(employee.employeeId, document.file, authSession.token);
        if (document.documentId) {
          await apiRequest(`/api/employees/${employee.employeeId}/documents/${document.documentId}`, {
            method: "DELETE",
            token: authSession.token,
          });
        }
      }
      await loadEmployeeDetails(employee.employeeId);
      setEmployeeNotice("Employee profile changes were saved to the HRMS database.");
      setEmployeeNoticeIsError(false);
    } catch (error) {
      return { error: error.message };
    }
  }

  async function deleteEmployee(id, reason) {
    const employee = employees.find((item) => item.id === id);
    if (!employee) return { error: "Employee record not found." };
    try {
      await apiRequest(`/api/employees/${employee.employeeId}`, {
        method: "DELETE",
        token: authSession.token,
        body: { reason },
      });
      setEmployees((current) => current.filter((item) => item.employeeId !== employee.employeeId));
      setEmployeeNotice(`${employee.fullName} was deleted and removed from the active directory.`);
      setEmployeeNoticeIsError(false);
    } catch (error) {
      return { error: error.message };
    }
  }

  async function loadEmployeeDetails(employeeId) {
    const [details, documentResult] = await Promise.all([
      apiRequest(`/api/employees/${employeeId}/profile-details`, { token: authSession.token }),
      apiRequest(`/api/employees/${employeeId}/documents`, { token: authSession.token }),
    ]);
    const profile = details.profile;
    const currentEmployment = details.currentEmployment;
    const contact = details.emergencyContact;
    const currentEmployee = employees.find((entry) => entry.employeeId === employeeId);
    const completeEmployee = {
      ...currentEmployee,
      fullName: profile.fullName ?? "",
      email: profile.email ?? "",
      phone: profile.phone ?? "",
      departmentId: profile.departmentId ?? profile.department?.departmentId ?? null,
      positionId: profile.positionId ?? profile.position?.positionId ?? null,
      jobTitle: profile.position?.name ?? currentEmployment?.positionName ?? "",
      joined: currentEmployment?.startDate?.slice(0, 10) ?? "",
      status: profile.isActive ? "Active" : "Inactive",
      dateOfBirth: profile.dateOfBirth?.slice(0, 10) ?? "",
      gender: profile.gender ?? "",
      nationalId: profile.nationalId ?? "",
      nationality: profile.nationality ?? "",
      maritalStatus: profile.maritalStatus ?? "",
      personalEmail: profile.personalEmail ?? "",
      residentialAddress: profile.residentialAddress ?? "",
      city: profile.city ?? "",
      country: profile.country ?? "",
      postalCode: profile.postalCode ?? "",
      employeeAlternativePhone: profile.alternativePhone ?? "",
      currentEmployment,
      employmentType: currentEmployment?.employmentType ?? "",
      managerName: currentEmployment?.managerName ?? "",
      workLocation: currentEmployment?.workLocation ?? "",
      companyName: currentEmployment?.companyName ?? "",
      emergencyContact: contact,
      emergencyName: contact?.fullName ?? "",
      relationship: contact?.relationship ?? "",
      emergencyPhone: contact?.phone ?? "",
      emergencyEmail: contact?.email ?? "",
      emergencyAddress: contact?.address ?? "",
      emergencyCity: contact?.city ?? "",
      emergencyAlternativePhone: contact?.alternativePhone ?? "",
      documents: documentResult.documents.map((document) => ({
        ...document,
        id: document.documentId,
        name: document.originalName,
        size: `${Math.max(1, Math.round(document.sizeBytes / 1024))} KB`,
      })),
    };
    setEmployees((current) => current.map((entry) =>
      entry.employeeId === employeeId ? completeEmployee : entry,
    ));
    return completeEmployee;
  }

  async function beginEditEmployee(id, returnView = "directory") {
    const employee = employees.find((entry) => entry.id === id);
    if (!employee) return;
    try {
      await loadEmployeeDetails(employee.employeeId);
      setSelectedEmployeeId(id);
      setEditReturnView(returnView);
      setEmployeeNotice("");
      setEmployeeNoticeIsError(false);
      navigateToView("editEmployee");
    } catch (error) {
      setEmployeeNotice(error.message);
      setEmployeeNoticeIsError(true);
    }
  }

  async function beginViewEmployee(id) {
    const employee = employees.find((entry) => entry.id === id);
    if (!employee) return;
    try {
      await loadEmployeeDetails(employee.employeeId);
      setSelectedEmployeeId(id);
      setEmployeeNotice("");
      setEmployeeNoticeIsError(false);
      navigateToView("viewEmployee");
    } catch (error) {
      setEmployeeNotice(error.message);
      setEmployeeNoticeIsError(true);
    }
  }

  async function downloadDocument(employee, employeeDocument) {
    try {
      const blob = await downloadEmployeeDocument(employee.employeeId, employeeDocument.documentId, authSession.token);
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = employeeDocument.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setEmployeeNotice(error.message);
      setEmployeeNoticeIsError(true);
    }
  }

  function clearSessionState() {
    setAuthSession(null);
    setAuthUser(null);
    setPerformanceContext(null);
    setActiveRole("Employee");
    setActiveView("dashboard");
    setDepartments([]);
    setEmployees([]);
    setPositions([]);
    setDashboardSummary(null);
    setWorkspaceError("");
    setEmployeeNotice("");
    setEmployeeNoticeIsError(false);
    setSignOutError("");
  }

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await apiRequest("/api/auth/logout", { method: "POST", token: authSession.token, body: {} });
      clearSessionState();
      return true;
    } catch (error) {
      if (error.status === 401) {
        clearSessionState();
        return true;
      }
      setSignOutError(error.message || "Unable to sign out.");
      return false;
    } finally {
      setSigningOut(false);
    }
  }

  function retryWorkspaceLoad() {
    setReloadWorkspace((current) => current + 1);
  }

  const managementPage =
    activeView === "departments" || activeView === "positions";
  const employeePage = ["directory", "addEmployee", "editEmployee", "viewEmployee"].includes(activeView);
  const departmentItems = departments;
  const positionItems = positions;

  if (!authSession) {
    return <AuthExperience onAuthenticated={setAuthSession} />;
  }

  if (workspaceLoading) {
    return <main className="auth-page"><section className="auth-card" aria-live="polite">Loading your HRMS workspace…</section></main>;
  }
  if (workspaceError) {
    return (
      <main className="auth-page">
        <section className="auth-card" role="alert">
          <h1>Unable to load the HRMS workspace</h1>
          <p>{workspaceError}</p>
          <button className="auth-submit" onClick={retryWorkspaceLoad} type="button">Retry</button>
          <button className="auth-back-button" onClick={signOut} type="button">Sign out</button>
        </section>
      </main>
    );
  }

  const managementAllowed = ["System Administrator", "HR Manager", "HR Officer"].includes(activeRole);
  const canManageCurrentOrganization = activeView === "departments"
    ? activeRole === "HR Manager"
    : ["System Administrator", "HR Manager", "HR Officer"].includes(activeRole);
  const employeeWorkspaceAllowed = managementAllowed || activeRole === "Department Manager";

  return (
    <div className="app-shell">
      <Sidebar
        activeRole={activeRole}
        activeView={activeView}
        onNavigate={navigateToView}
        onSignOut={signOut}
        payrollTarget={payrollNavigationTarget}
        profileName={authUser?.employee?.fullName ?? authUser?.email ?? "Account"}
        profileRole={authUser?.roles?.join(" · ") || activeRole}
        signOutError={signOutError}
        signingOut={signingOut}
        userContext={authUser}
      />
      <main className="main-content">
        <header className="mobile-header">
          <a className="brand" href="#" onClick={() => navigateToView("dashboard")}>HRMS<span>.</span></a>
          <span className="mobile-role">{activeRole}</span>
          <ProfileMenu
            compact
            onSignOut={signOut}
            profileName={authUser?.employee?.fullName ?? authUser?.email ?? "Account"}
            profileRole={authUser?.roles?.join(" · ") || activeRole}
            signOutError={signOutError}
            signingOut={signingOut}
            userContext={authUser}
          />
        </header>
        <div className={`workspace ${activeView === "payroll" || activeView === "my-payslip" ? "workspace-payroll" : ""}`}>
          {activeView === "dashboard" ? (
            <Dashboard activeRole={activeRole} dashboardSummary={dashboardSummary} onNavigate={navigateToView} user={authUser} />
          ) : employeePage && employeeWorkspaceAllowed && (activeView !== "addEmployee" || managementAllowed) ? (
            <EmployeeWorkspace
              activeRole={activeRole}
              activeView={activeView}
              departments={departments}
              editReturnView={editReturnView}
              employees={employees}
              notice={employeeNotice}
              noticeIsError={employeeNoticeIsError}
              onCreate={createEmployee}
              onDelete={deleteEmployee}
              onDownload={downloadDocument}
              onEdit={beginEditEmployee}
              onNavigate={navigateToView}
              onUpdate={updateEmployee}
              onView={beginViewEmployee}
              positions={positions}
              selectedEmployeeId={selectedEmployeeId}
            />
          ) : managementPage && (managementAllowed || activeRole === "Department Manager") ? (
            <ManagementWorkspace
              activeRole={activeRole}
              departments={departments}
              entityLabel={activeView === "departments" ? "Department" : "Job Position"}
              items={activeView === "departments" ? departmentItems : positionItems}
              onCreate={canManageCurrentOrganization
                ? (activeView === "departments" ? createDepartment : createPosition)
                : async () => ({ error: "You do not have permission to change this organization data." })}
              onDelete={canManageCurrentOrganization
                ? (activeView === "departments" ? deleteDepartment : deletePosition)
                : async () => ({ error: "You do not have permission to delete this organization data." })}
              onUpdate={canManageCurrentOrganization
                ? (activeView === "departments" ? updateDepartment : updatePosition)
                : async () => ({ error: "You do not have permission to change this organization data." })}
              type={activeView === "departments" ? "department" : "position"}
            />

          ) : activeView === "leave" ? (
            <LeaveWorkspace />
          ) : activeView === "attendance" ? (
            <AttendanceWorkspace />

          ) : ["performance", "my-performance", "payroll", "my-payslip"].includes(activeView) ? (
            <PerformanceAccess
              activeView={activeView}
              initialContext={performanceContext}
              onContextChange={setPerformanceContext}
              onNavigate={navigateToView}
            />

          ) : (
            <PlaceholderPage name={pageLabels[activeView] ?? "HRMS workspace"} />
          )}
        </div>
      </main>
    </div>
  );
}

import { useEffect, useState } from "react";
import { apiRequest } from "./api/client.js";
import AuthenticationWorkspace from "./components/AuthenticationWorkspace.jsx";
import ApplicantsWorkspace from "./components/ApplicantsWorkspace.jsx";
import BackendUnavailableWorkspace from "./components/BackendUnavailableWorkspace.jsx";
import InterviewScheduleFormWorkspace from "./components/InterviewScheduleFormWorkspace.jsx";
import InterviewSchedulingWorkspace from "./components/InterviewSchedulingWorkspace.jsx";
import ManagementWorkspace from "./components/ManagementWorkspace.jsx";
import RecruitmentWorkspace from "./components/RecruitmentWorkspace.jsx";
import Sidebar from "./components/Sidebar.jsx";
import VacancyFormWorkspace from "./components/VacancyFormWorkspace.jsx";

const tokenStorageKey = "hrms_access_token";

function mapDepartment(department) {
  return {
    id: department.departmentId,
    name: department.name,
    employees: department._count?.employees ?? 0,
    positionCount: department._count?.positions ?? 0,
    vacancyCount: department._count?.vacancies ?? 0,
  };
}

function mapPosition(position) {
  return {
    id: position.positionId,
    name: position.name,
    departmentId: position.departmentId,
    departmentName: position.department?.name ?? "",
    employees: position._count?.employees ?? 0,
    vacancies: position._count?.vacancies ?? 0,
  };
}

function sortPositions(positions) {
  return [...positions].sort((left, right) =>
    left.departmentId - right.departmentId || left.name.localeCompare(right.name),
  );
}

function mapVacancy(vacancy) {
  return {
    id: vacancy.vacancyId,
    departmentId: vacancy.departmentId,
    department: vacancy.department?.name ?? "",
    positionId: vacancy.positionId,
    position: vacancy.position?.name ?? "",
    title: vacancy.jobTitle,
    description: vacancy.jobDescription ?? "",
    skills: vacancy.requirements ?? "",
    numberOfVacancies: vacancy.numberOfVacancies,
    environmentType: vacancy.environmentType ?? "Full-time",
    workMode: vacancy.workMode ?? "On-site",
    location: vacancy.location ?? "",
    experience: vacancy.experience ?? "",
    salaryRange: vacancy.salaryRange ?? "",
    applicationDeadline: vacancy.applicationDeadline?.slice(0, 10) ?? "",
    hiringManager: vacancy.hiringManager ?? "",
    postedDate: vacancy.publishedAt?.slice(0, 10) ?? "",
    applications: vacancy._count?.applications ?? 0,
    status: vacancy.status,
  };
}

function mapApplication(application) {
  return {
    id: application.applicationId,
    candidateId: application.candidate.candidateId,
    name: application.candidate.fullName,
    email: application.candidate.email,
    phone: application.candidate.phone ?? "",
    appliedDate: application.applicationDate.slice(0, 10),
    status: application.status,
  };
}

function mapInterview(interview) {
  const interviewDate = new Date(interview.interviewDate);
  const status = {
    Scheduled: "Upcoming",
    Completed: "Completed",
    Cancelled: "Cancelled",
  }[interview.interviewStatus] ?? interview.interviewStatus;

  return {
    id: interview.interviewId,
    applicationId: interview.application.applicationId,
    interviewerEmployeeId: interview.interviewerEmployeeId,
    candidate: interview.application.candidate.fullName,
    candidateEmail: interview.application.candidate.email,
    jobRole: interview.application.vacancy.jobTitle,
    vacancyId: interview.application.vacancy.vacancyId,
    date: [
      interviewDate.getFullYear(),
      String(interviewDate.getMonth() + 1).padStart(2, "0"),
      String(interviewDate.getDate()).padStart(2, "0"),
    ].join("-"),
    time: `${String(interviewDate.getHours()).padStart(2, "0")}:${String(interviewDate.getMinutes()).padStart(2, "0")}`,
    interviewDate: interview.interviewDate,
    type: interview.interviewType ?? "",
    durationMinutes: interview.durationMinutes,
    location: interview.meetingLocation ?? "",
    status,
  };
}

function ApiLoadingWorkspace({
  error,
  loadingMessage = "Connecting to the HRMS API...",
  onRetry,
  title = "organization data",
}) {
  return (
    <section aria-live="polite" className="api-state-panel panel">
      <p className="eyebrow">LIVE HRMS DATA</p>
      <h1>{error ? `Unable to load ${title}` : `Loading ${title}`}</h1>
      <p>{error || loadingMessage}</p>
      {error && <button className="button button-secondary" onClick={onRetry} type="button">Try again</button>}
    </section>
  );
}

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
  const [accessToken, setAccessToken] = useState(() => sessionStorage.getItem(tokenStorageKey) || "");
  const [profile, setProfile] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [positions, setPositions] = useState([]);
  const [vacancies, setVacancies] = useState([]);
  const [recruitmentStatus, setRecruitmentStatus] = useState("idle");
  const [recruitmentError, setRecruitmentError] = useState("");
  const [selectedVacancy, setSelectedVacancy] = useState(null);
  const [applications, setApplications] = useState([]);
  const [applicationsStatus, setApplicationsStatus] = useState("idle");
  const [applicationsError, setApplicationsError] = useState("");
  const [interviews, setInterviews] = useState([]);
  const [interviewSummary, setInterviewSummary] = useState(null);
  const [interviewPagination, setInterviewPagination] = useState({ page: 1, limit: 50, total: 0, totalPages: 0 });
  const [interviewQuery, setInterviewQuery] = useState({ page: 1, status: "Scheduled" });
  const [interviewStatus, setInterviewStatus] = useState("idle");
  const [interviewError, setInterviewError] = useState("");
  const [interviewOptions, setInterviewOptions] = useState({ applications: [], interviewers: [] });
  const [interviewOptionsStatus, setInterviewOptionsStatus] = useState("idle");
  const [interviewOptionsError, setInterviewOptionsError] = useState("");
  const [editingInterview, setEditingInterview] = useState(null);
  const [isSavingInterview, setIsSavingInterview] = useState(false);
  const [editingVacancy, setEditingVacancy] = useState(null);
  const [organizationStatus, setOrganizationStatus] = useState("loading");
  const [organizationError, setOrganizationError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [interviewReloadVersion, setInterviewReloadVersion] = useState(0);

  useEffect(() => {
    if (!accessToken) {
      setOrganizationStatus("idle");
      setProfile(null);
      setDepartments([]);
      setPositions([]);
      return undefined;
    }

    const controller = new AbortController();
    setOrganizationStatus("loading");
    setOrganizationError("");

    Promise.all([
      apiRequest("/employees/me", { token: accessToken, signal: controller.signal }),
      apiRequest("/departments", { token: accessToken, signal: controller.signal }),
      apiRequest("/positions", { token: accessToken, signal: controller.signal }),
    ]).then(([profileResponse, departmentResponse, positionResponse]) => {
      setProfile(profileResponse.employee);
      setDepartments(departmentResponse.departments.map(mapDepartment));
      setPositions(positionResponse.positions.map(mapPosition));
      setOrganizationStatus("ready");
    }).catch((error) => {
      if (error.name === "AbortError") return;
      if (error.status === 401) {
        sessionStorage.removeItem(tokenStorageKey);
        setAccessToken("");
        return;
      }
      setOrganizationError(error.message || "Unable to load live organization data.");
      setOrganizationStatus("error");
    });

    return () => controller.abort();
  }, [accessToken, reloadVersion]);

  useEffect(() => {
    if (!accessToken || activeView !== "recruitment") return undefined;

    const controller = new AbortController();
    setRecruitmentStatus("loading");
    setRecruitmentError("");
    apiRequest("/v1/recruitment/vacancies", {
      token: accessToken,
      signal: controller.signal,
    }).then((response) => {
      setVacancies(response.vacancies.map(mapVacancy));
      setRecruitmentStatus("ready");
    }).catch((error) => {
      if (error.name === "AbortError") return;
      if (error.status === 401) {
        sessionStorage.removeItem(tokenStorageKey);
        setAccessToken("");
        return;
      }
      setRecruitmentError(error.message || "Unable to load vacancies.");
      setRecruitmentStatus("error");
    });

    return () => controller.abort();
  }, [accessToken, activeView, reloadVersion]);

  useEffect(() => {
    if (!accessToken || activeView !== "applicants" || !selectedVacancy) return undefined;

    const controller = new AbortController();
    setApplicationsStatus("loading");
    setApplicationsError("");
    apiRequest(`/v1/recruitment/vacancies/${selectedVacancy.id}/applications`, {
      token: accessToken,
      signal: controller.signal,
    }).then((response) => {
      setApplications(response.applications.map(mapApplication));
      setApplicationsStatus("ready");
    }).catch((error) => {
      if (error.name === "AbortError") return;
      if (error.status === 401) {
        sessionStorage.removeItem(tokenStorageKey);
        setAccessToken("");
        return;
      }
      setApplicationsError(error.message || "Unable to load applications.");
      setApplicationsStatus("error");
    });

    return () => controller.abort();
  }, [accessToken, activeView, selectedVacancy, reloadVersion]);

  useEffect(() => {
    if (!accessToken || activeView !== "interviews") return undefined;

    const controller = new AbortController();
    const search = new URLSearchParams();
    Object.entries(interviewQuery).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") search.set(key, value);
    });

    setInterviewStatus("loading");
    setInterviewError("");
    apiRequest(`/v1/interviews?${search.toString()}`, {
      token: accessToken,
      signal: controller.signal,
    }).then((response) => {
      setInterviews(response.data.map(mapInterview));
      setInterviewSummary(response.summary);
      setInterviewPagination(response.pagination);
      setInterviewStatus("ready");
    }).catch((error) => {
      if (error.name === "AbortError") return;
      if (error.status === 401) {
        sessionStorage.removeItem(tokenStorageKey);
        setAccessToken("");
        return;
      }
      setInterviewError(error.message || "Unable to load interviews.");
      setInterviewStatus("error");
    });

    return () => controller.abort();
  }, [accessToken, activeView, interviewQuery, interviewReloadVersion]);

  useEffect(() => {
    if (!accessToken || (activeView !== "interviews" && activeView !== "interview-form")) return undefined;

    const controller = new AbortController();
    setInterviewOptionsStatus("loading");
    setInterviewOptionsError("");
    apiRequest("/v1/interviews/options", {
      token: accessToken,
      signal: controller.signal,
    }).then((response) => {
      setInterviewOptions(response.data);
      setInterviewOptionsStatus("ready");
    }).catch((error) => {
      if (error.name === "AbortError") return;
      if (error.status === 401) {
        sessionStorage.removeItem(tokenStorageKey);
        setAccessToken("");
        return;
      }
      setInterviewOptionsError(error.message || "Unable to load applications and interviewers.");
      setInterviewOptionsStatus("error");
    });

    return () => controller.abort();
  }, [accessToken, activeView, interviewReloadVersion]);

  async function request(path, options = {}) {
    try {
      return await apiRequest(path, { ...options, token: accessToken });
    } catch (error) {
      if (error.status === 401) {
        sessionStorage.removeItem(tokenStorageKey);
        setAccessToken("");
      }
      throw error;
    }
  }

  function handleAuthenticated(token) {
    sessionStorage.setItem(tokenStorageKey, token);
    setAccessToken(token);
    setLogoutError("");
  }

  function navigateTo(view) {
    setActiveView(view);
    setSuccessMessage("");
  }

  async function handleLogout() {
    setIsLoggingOut(true);
    setLogoutError("");
    try {
      await request("/auth/logout", { method: "POST" });
      sessionStorage.removeItem(tokenStorageKey);
      setAccessToken("");
    } catch (error) {
      if (error.status !== 401) setLogoutError(error.message || "Unable to sign out.");
    } finally {
      setIsLoggingOut(false);
    }
  }

  async function createDepartment(values) {
    setSuccessMessage("");
    const response = await request("/departments", {
      method: "POST",
      body: { name: values.name },
    });
    const department = mapDepartment(response.department);
    setDepartments((current) => [...current, department].sort((left, right) => left.name.localeCompare(right.name)));
    setSuccessMessage("Department created successfully");
  }

  async function updateDepartment(id, values) {
    setSuccessMessage("");
    const response = await request(`/departments/${id}`, {
      method: "PATCH",
      body: { name: values.name },
    });
    setDepartments((current) => current
      .map((department) => department.id === id
        ? { ...department, name: response.department.name }
        : department)
      .sort((left, right) => left.name.localeCompare(right.name)));
    setPositions((current) => current.map((position) => position.departmentId === id
      ? { ...position, departmentName: response.department.name }
      : position));
    setSuccessMessage("Department updated successfully");
  }

  async function createPosition(values) {
    setSuccessMessage("");
    const response = await request("/positions", {
      method: "POST",
      body: { name: values.name, departmentId: values.departmentId },
    });
    const position = mapPosition(response.position);
    setPositions((current) => sortPositions([...current, position]));
    setDepartments((current) => current.map((department) => department.id === position.departmentId
      ? { ...department, positionCount: department.positionCount + 1 }
      : department));
    setSuccessMessage("Job position created successfully");
  }

  async function updatePosition(id, values) {
    setSuccessMessage("");
    const previousPosition = positions.find((position) => position.id === id);
    const response = await request(`/positions/${id}`, {
      method: "PATCH",
      body: { name: values.name, departmentId: values.departmentId },
    });
    const updated = mapPosition(response.position);
    setPositions((current) => sortPositions(current.map((position) => position.id === id
      ? {
          ...position,
          name: updated.name,
          departmentId: updated.departmentId,
          departmentName: updated.departmentName,
        }
      : position)));
    if (previousPosition && previousPosition.departmentId !== updated.departmentId) {
      setDepartments((current) => current.map((department) => {
        if (department.id === previousPosition.departmentId) {
          return { ...department, positionCount: Math.max(0, department.positionCount - 1) };
        }
        if (department.id === updated.departmentId) {
          return { ...department, positionCount: department.positionCount + 1 };
        }
        return department;
      }));
    }
    setSuccessMessage("Job position updated successfully");
  }

  async function saveVacancy(values) {
    setRecruitmentError("");
    const editing = Boolean(editingVacancy);
    const response = await request(
      editing
        ? `/v1/recruitment/vacancies/${editingVacancy.id}`
        : "/v1/recruitment/vacancies",
      {
        method: editing ? "PATCH" : "POST",
        body: values,
      },
    );
    const savedVacancy = mapVacancy(response.vacancy);
    if (editing) {
      setVacancies((current) => current.map((vacancy) =>
        vacancy.id === savedVacancy.id ? savedVacancy : vacancy));
    }
    setEditingVacancy(null);
    setSuccessMessage(editing ? "Vacancy updated successfully." : "Vacancy created successfully.");
    setActiveView("recruitment");
    setReloadVersion((current) => current + 1);
  }

  async function deleteVacancy(vacancy) {
    if (!window.confirm(`Delete "${vacancy.title}"? Vacancies with applications cannot be deleted.`)) {
      return;
    }
    setRecruitmentError("");
    try {
      await request(`/v1/recruitment/vacancies/${vacancy.id}`, { method: "DELETE" });
      setVacancies((current) => current.filter((item) => item.id !== vacancy.id));
      setSuccessMessage("Vacancy deleted successfully.");
    } catch (error) {
      setRecruitmentError(error.message || "Unable to delete vacancy.");
    }
  }

  async function addApplication(values) {
    const response = await request(
      `/v1/recruitment/vacancies/${selectedVacancy.id}/applications`,
      { method: "POST", body: values },
    );
    setApplications((current) => [mapApplication(response.application), ...current]);
    setVacancies((current) => current.map((vacancy) => vacancy.id === selectedVacancy.id
      ? { ...vacancy, applications: vacancy.applications + 1 }
      : vacancy));
  }

  async function updateApplicationStatus(applicationId, status) {
    const response = await request(
      `/v1/recruitment/applications/${applicationId}/status`,
      { method: "PATCH", body: { status } },
    );
    const updated = mapApplication(response.application);
    setApplications((current) => current.map((application) =>
      application.id === applicationId ? updated : application));
  }

  async function saveInterview(values) {
    setIsSavingInterview(true);
    setInterviewError("");
    try {
      const editing = Boolean(editingInterview);
      const body = editing
        ? {
            interviewerEmployeeId: values.interviewerEmployeeId,
            interviewDate: values.interviewDate,
            interviewType: values.interviewType,
            durationMinutes: values.durationMinutes,
            meetingLocation: values.meetingLocation,
          }
        : values;
      await request(
        editing ? `/v1/interviews/${editingInterview.id}` : "/v1/interviews",
        { method: editing ? "PATCH" : "POST", body },
      );
      setEditingInterview(null);
      setSuccessMessage(editing ? "Interview updated successfully." : "Interview scheduled successfully.");
      setActiveView("interviews");
      setInterviewReloadVersion((current) => current + 1);
    } finally {
      setIsSavingInterview(false);
    }
  }

  async function updateInterviewStatus(interviewId, status) {
    setInterviewError("");
    try {
      await request(
        status === "Cancelled"
          ? `/v1/interviews/${interviewId}/cancel`
          : `/v1/interviews/${interviewId}`,
        {
          method: "PATCH",
          ...(status === "Cancelled" ? {} : { body: { interviewStatus: "Completed" } }),
        },
      );
      setSuccessMessage(status === "Cancelled" ? "Interview cancelled." : "Interview marked completed.");
      setInterviewReloadVersion((current) => current + 1);
    } catch (error) {
      setInterviewError(error.message || "Unable to update the interview.");
    }
  }

  const managementPage =
    activeView === "departments" || activeView === "positions";
  const navigationView =
    activeView === "vacancy-form" || activeView === "applicants" || activeView === "interviews" || activeView === "interview-form"
      ? "recruitment"
      : activeView;

  if (!accessToken) {
    return <AuthenticationWorkspace onAuthenticated={handleAuthenticated} />;
  }

  let pageContent;
  if (managementPage && organizationStatus !== "ready") {
    pageContent = (
      <ApiLoadingWorkspace
        error={organizationStatus === "error" ? organizationError : ""}
        onRetry={() => setReloadVersion((current) => current + 1)}
      />
    );
  } else if (managementPage) {
    pageContent = (
      <ManagementWorkspace
        departments={departments}
        entityLabel={activeView === "departments" ? "Department" : "Job Position"}
        items={activeView === "departments" ? departments : positions}
        onCreate={activeView === "departments" ? createDepartment : createPosition}
        onUpdate={activeView === "departments" ? updateDepartment : updatePosition}
        successMessage={successMessage}
        type={activeView === "departments" ? "department" : "position"}
      />
    );
  } else if (activeView === "recruitment") {
    pageContent = (
      <RecruitmentWorkspace
        error={recruitmentError}
        isLoading={recruitmentStatus === "loading"}
        onDeleteVacancy={deleteVacancy}
        onOpenInterviews={() => {
          setSuccessMessage("");
          setActiveView("interviews");
        }}
        onEditVacancy={(vacancy) => {
          setEditingVacancy(vacancy);
          setActiveView("vacancy-form");
        }}
        onPostVacancy={() => {
          setEditingVacancy(null);
          setActiveView("vacancy-form");
        }}
        onRetry={() => setReloadVersion((current) => current + 1)}
        onViewApplicants={(vacancy) => {
          setSelectedVacancy(vacancy);
          setActiveView("applicants");
        }}
        successMessage={successMessage}
        vacancies={vacancies}
      />
    );
  } else if (activeView === "vacancy-form") {
    pageContent = organizationStatus === "ready" ? (
      <VacancyFormWorkspace
        departments={departments}
        initialValues={editingVacancy}
        onCancel={() => {
          setEditingVacancy(null);
          setActiveView("recruitment");
        }}
        onSave={saveVacancy}
        positions={positions}
      />
    ) : (
      <ApiLoadingWorkspace
        error={organizationStatus === "error" ? organizationError : ""}
        onRetry={() => setReloadVersion((current) => current + 1)}
      />
    );
  } else if (activeView === "applicants") {
    pageContent = selectedVacancy ? (
      <ApplicantsWorkspace
        applications={applications}
        error={applicationsError}
        isLoading={applicationsStatus === "loading"}
        onAddApplicant={addApplication}
        onBack={() => setActiveView("recruitment")}
        onRetry={() => setReloadVersion((current) => current + 1)}
        onUpdateStatus={updateApplicationStatus}
        vacancy={selectedVacancy}
      />
    ) : (
      <BackendUnavailableWorkspace
        description="Select a vacancy from the Recruitment page to view its applications."
        title="Applicants"
      />
    );
  } else if (activeView === "interviews") {
    pageContent = (
      <InterviewSchedulingWorkspace
        error={interviewError}
        interviews={interviews}
        isLoading={interviewStatus === "loading"}
        onApplyFilters={(filters) => setInterviewQuery((current) => ({ ...current, ...filters, page: 1 }))}
        onBack={() => setActiveView("recruitment")}
        onEditInterview={(interview) => {
          setEditingInterview(interview);
          setActiveView("interview-form");
        }}
        onOpenSchedule={() => {
          setEditingInterview(null);
          setActiveView("interview-form");
        }}
        onPageChange={(page) => setInterviewQuery((current) => ({ ...current, page }))}
        onRetry={() => setInterviewReloadVersion((current) => current + 1)}
        onUpdateStatus={updateInterviewStatus}
        pagination={interviewPagination}
        summary={interviewSummary}
        successMessage={successMessage}
        vacancies={vacancies}
      />
    );
  } else if (activeView === "interview-form") {
    pageContent = interviewOptionsStatus === "ready" ? (
      <InterviewScheduleFormWorkspace
        applications={interviewOptions.applications}
        initialInterview={editingInterview}
        interviewers={interviewOptions.interviewers}
        isSaving={isSavingInterview}
        onCancel={() => {
          setEditingInterview(null);
          setActiveView("interviews");
        }}
        onSave={saveInterview}
      />
    ) : (
      <ApiLoadingWorkspace
        error={interviewOptionsStatus === "error" ? interviewOptionsError : ""}
        loadingMessage="Loading available applications and interviewers..."
        onRetry={() => setInterviewReloadVersion((current) => current + 1)}
        title="interview options"
      />
    );
  } else {
    pageContent = <PlaceholderPage name={pageLabels[activeView] ?? "HRMS workspace"} />;
  }

  return (
    <div className="app-shell">
      <Sidebar
        activeView={navigationView}
        isLoggingOut={isLoggingOut}
        onLogout={handleLogout}
        onNavigate={navigateTo}
        profile={profile}
      />
      <main className="main-content">
        <header className="mobile-header">
          <a className="brand" href="#" onClick={() => navigateTo("dashboard")}>HRMS<span>.</span></a>
          <label className="sr-only" htmlFor="mobile-navigation">Navigate to</label>
          <select
            className="mobile-nav-select"
            id="mobile-navigation"
            onChange={(event) => navigateTo(event.target.value)}
            value={navigationView}
          >
            {Object.entries(pageLabels).map(([view, label]) => (
              <option key={view} value={view}>{label}</option>
            ))}
            <option value="departments">Departments</option>
            <option value="positions">Job Positions</option>
          </select>
          <button className="mobile-logout" disabled={isLoggingOut} onClick={handleLogout} type="button">
            {isLoggingOut ? "Signing out..." : "Sign out"}
          </button>
        </header>
        <div className="workspace">
          {logoutError && <p className="api-inline-error" role="alert">{logoutError}</p>}
          {pageContent}
        </div>
      </main>
    </div>
  );
}

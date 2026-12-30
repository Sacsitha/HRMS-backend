// Central API client for Leave, Attendance, and Leave Report endpoints.
// Sends cookies by default so session-based authentication works via the Vite /api proxy.

// Base URL comes from Vite env if set; otherwise relative /api uses the Vite dev proxy.
const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

// Shared HTTP helper: sends JSON requests with cookies and normalizes backend errors.
async function request(path, options = {}) {
  // Attach JSON content-type only when sending a request body.
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  };

  // Send request with credentials so the HTTP-only session cookie is included.
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: "include",
      headers,
    });
  } catch {
    // Network or offline server failure (backend unreachable).
    const error = new Error("Unable to reach the backend API. Make sure the server is running.");
    error.code = "NETWORK_ERROR";
    error.status = 0;
    throw error;
  }

  // Safely parse JSON response; leave payload as null if the body is empty or non-JSON.
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  // Convert HTTP errors or { success: false } envelopes into a thrown Error with status & code.
  if (!response.ok || (payload && payload.success === false)) {
    const message =
      payload?.message ||
      payload?.error?.message ||
      (typeof payload?.error === "string" ? payload.error : null) ||
      `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.code = payload?.error?.code || "REQUEST_ERROR";
    throw error;
  }

  // Unwrap the standard { success, message, data } envelope for callers.
  return payload?.data ?? payload;
}

// Converts non-empty filter fields into a URL query string (e.g. "?month=5&year=2026").
function buildQuery(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}

// --- Leave Types & Policy Audits (UC-G04 / HP-4 / TC-FE08-01, TC-LT-FE01 to FE04) ---
export function getLeaveTypes() {
  return request("/api/v1/leave-types");
}

export function createLeaveType(payload) {
  return request("/api/v1/leave-types", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateLeaveType(id, payload) {
  return request(`/api/v1/leave-types/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteLeaveType(id) {
  return request(`/api/v1/leave-types/${id}`, { method: "DELETE" });
}

export function getLeaveTypeAudits(id) {
  return request(`/api/v1/leave-types/${id}/audits`);
}

// --- Leave: Employee self-service (UC-G04 / FE-08 / TC-FE08-02 to TC-FE08-05) ---
export function applyLeave(payload) {
  return request("/api/v1/leave/apply", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getMyLeaves() {
  return request("/api/v1/leave/my");
}

export function getLeaveBalance(year) {
  return request(`/api/v1/leave/balance${buildQuery({ year })}`);
}

export function cancelLeave(id) {
  return request(`/api/v1/leave/${id}`, { method: "DELETE" });
}

// --- Leave: Department Manager approval queue (UC-G04 / FE-09 / TC-FE09-01 to TC-FE09-03) ---
export function getPendingLeaves() {
  return request("/api/v1/leave/pending");
}

export function getAllLeaves() {
  return request("/api/v1/leave/all");
}

export function approveLeave(id) {
  return request(`/api/v1/leave/${id}/approve`, { method: "PUT" });
}

export function rejectLeave(id) {
  return request(`/api/v1/leave/${id}/reject`, { method: "PUT" });
}

// --- Leave Summary Report: HR Manager only (FE-09 / TC-FE09-04 to TC-FE09-05) ---
export function getLeaveSummary({ from, to, status } = {}) {
  return request(`/api/v1/leave-reports/summary${buildQuery({ from, to, status })}`);
}

// --- Attendance (UC-G05 / FE-10 / TC-FE10-01 to TC-FE10-05) ---
export function checkInEmployee(employeeId) {
  return request("/api/v1/attendance/checkin", {
    method: "POST",
    body: JSON.stringify({ employeeId: Number(employeeId) }),
  });
}

export function checkOutEmployee(employeeId) {
  return request("/api/v1/attendance/checkout", {
    method: "PUT",
    body: JSON.stringify({ employeeId: Number(employeeId) }),
  });
}

// Builds either from/to or month/year query params for attendance read APIs (BE-17 / UC-G05).
function buildAttendanceQuery(month, year, range) {
  if (range && (range.from || range.to)) {
    return buildQuery({ from: range.from, to: range.to });
  }
  return buildQuery({ month, year });
}

export function getMyAttendance(month, year, range) {
  return request(`/api/v1/attendance/my${buildAttendanceQuery(month, year, range)}`);
}

export function getEmployeeAttendance(employeeId, month, year, range) {
  return request(`/api/v1/attendance/employee/${employeeId}${buildAttendanceQuery(month, year, range)}`);
}

export function getAttendanceReport(month, year, range) {
  return request(`/api/v1/attendance/report${buildAttendanceQuery(month, year, range)}`);
}

// --- Attendance Summary Report: HR Manager only (BE-17 / UC-G05) ---
export function getAttendanceSummary({ month, year, from, to } = {}) {
  const query = from || to ? buildQuery({ from, to }) : buildQuery({ month, year });
  return request(`/api/v1/attendance/summary${query}`);
}

// --- Work Schedules & Effective-Dated Assignments (HP-5 / UC-G05 / TC-WS-FE01 to FE05) ---
export function getWorkSchedules() {
  return request("/api/v1/work-schedules");
}

export function createWorkSchedule(payload) {
  return request("/api/v1/work-schedules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateWorkSchedule(id, payload) {
  return request(`/api/v1/work-schedules/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteWorkSchedule(id) {
  return request(`/api/v1/work-schedules/${id}`, { method: "DELETE" });
}

export function getScheduleAssignments({ employeeId, scheduleId } = {}) {
  return request(`/api/v1/work-schedules/assignments${buildQuery({ employeeId, scheduleId })}`);
}

export function getEffectiveSchedule(employeeId, date) {
  return request(`/api/v1/work-schedules/assignments/effective${buildQuery({ employeeId, date })}`);
}

export function assignWorkSchedule(payload) {
  return request("/api/v1/work-schedules/assignments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteScheduleAssignment(assignmentId) {
  return request(`/api/v1/work-schedules/assignments/${assignmentId}`, { method: "DELETE" });
}

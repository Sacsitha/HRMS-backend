// Central API client for Leave, Attendance, and Leave Report endpoints.
// Sends cookies by default so session-based authentication works via the Vite /api proxy.

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function request(path, options = {}) {
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  };

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: "include",
      headers,
    });
  } catch {
    const error = new Error("Unable to reach the backend API. Make sure the server is running.");
    error.code = "NETWORK_ERROR";
    error.status = 0;
    throw error;
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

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

  return payload?.data ?? payload;
}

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

// --- Leave Types ---
export function getLeaveTypes() {
  return request("/api/v1/leave-types");
}

// --- Leave (Employee) ---
export function applyLeave(payload) {
  return request("/api/v1/leave/apply", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getMyLeaves() {
  return request("/api/v1/leave/my");
}

export function getLeaveBalance() {
  return request("/api/v1/leave/balance");
}

export function cancelLeave(id) {
  return request(`/api/v1/leave/${id}`, { method: "DELETE" });
}

// --- Leave (Department Manager) ---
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

// --- Leave Summary Report (HR Manager) ---
export function getLeaveSummary({ from, to, status } = {}) {
  return request(`/api/v1/leave-reports/summary${buildQuery({ from, to, status })}`);
}

// --- Attendance ---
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

export function getMyAttendance(month, year) {
  return request(`/api/v1/attendance/my${buildQuery({ month, year })}`);
}

export function getEmployeeAttendance(employeeId, month, year) {
  return request(`/api/v1/attendance/employee/${employeeId}${buildQuery({ month, year })}`);
}

export function getAttendanceReport(month, year) {
  return request(`/api/v1/attendance/report${buildQuery({ month, year })}`);
}

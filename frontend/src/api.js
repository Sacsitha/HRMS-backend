export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest(path, options = {}) {
  const { timeoutMs, timeoutMessage, ...requestOptions } = options;
  const controller = timeoutMs ? new AbortController() : null;
  const resolvedTimeoutMessage = timeoutMessage || "The request timed out. Please try again.";
  let timeoutId = null;
  const timeoutPromise = controller
    ? new Promise((resolve, reject) => {
      timeoutId = globalThis.setTimeout(() => {
        controller.abort();
        reject(new ApiError(resolvedTimeoutMessage, 0));
      }, timeoutMs);
    })
    : null;

  try {
    const request = (async () => {
      const response = await fetch(path, {
        ...requestOptions,
        ...(controller ? { signal: controller.signal } : {}),
        credentials: "include",
        headers: {
          ...(requestOptions.body ? { "content-type": "application/json" } : {}),
          ...requestOptions.headers,
        },
      });
      const payload = await response.json().catch((error) => {
        if (controller?.signal.aborted) throw error;
        return null;
      });
      if (!response.ok) {
        const message =
          payload?.error?.message ??
          (typeof payload?.error === "string" ? payload.error : null) ??
          payload?.message ??
          `Request failed (${response.status})`;
        throw new ApiError(message, response.status);
      }
      if (payload?.success === false) {
        throw new ApiError(payload.message || "The request could not be completed.", response.status);
      }
      return payload;
    })();
    return await (timeoutPromise ? Promise.race([request, timeoutPromise]) : request);
  } catch (error) {
    if (controller?.signal.aborted) {
      throw new ApiError(resolvedTimeoutMessage, 0);
    }
    throw error;
  } finally {
    if (timeoutId !== null) globalThis.clearTimeout(timeoutId);
  }
}

export const performanceApi = {
  getContext: () => apiRequest("/api/v1/performance-context"),
  getMyHistory: () => apiRequest("/api/v1/performance-history/me?limit=100"),
  getMyGoals: (employeeId) =>
    apiRequest(`/api/v1/performance-goals/employee/${employeeId}?limit=100`),
  getTeamReviews: (periodLabel) =>
    apiRequest(`/api/v1/performance-evaluations/team?periodLabel=${encodeURIComponent(periodLabel)}&limit=100`),
  createEvaluation: (values) =>
    apiRequest("/api/v1/performance-evaluations", {
      method: "POST",
      body: JSON.stringify(values),
    }),
  updateEvaluation: (evaluationId, values) =>
    apiRequest(`/api/v1/performance-evaluations/${evaluationId}`, {
      method: "PATCH",
      body: JSON.stringify(values),
    }),
  submitEvaluation: (evaluationId) =>
    apiRequest(`/api/v1/performance-evaluations/${evaluationId}/submit`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  login: (email, password) =>
    apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  verifyOtp: (challengeId, emailOtp, smsOtp) =>
    apiRequest("/api/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ challengeId, emailOtp, smsOtp }),
    }),
  logout: () =>
    apiRequest("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({}),
      timeoutMs: 5_000,
      timeoutMessage: "Sign out timed out. The session status is unknown; check the backend and try again.",
    }),
};

export const payrollApi = {
    getPayroll: (month) => apiRequest(`/api/v1/payroll${month ? `?month=${encodeURIComponent(month)}` : ""}`),
    getMyPayslip: (month) => apiRequest(`/api/v1/payroll/me${month ? `?month=${encodeURIComponent(month)}` : ""}`),
    downloadMyPayslip: async (month) => {
      const response = await fetch(`/api/v1/payroll/me/pdf?month=${encodeURIComponent(month)}`, {
        credentials: "include",
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        const message = payload?.error?.message
          ?? (typeof payload?.error === "string" ? payload.error : null)
          ?? payload?.message
          ?? `Request failed (${response.status})`;
        throw new ApiError(message, response.status);
      }
      if (!response.headers.get("content-type")?.startsWith("application/pdf")) {
        throw new ApiError("The server did not return a payslip PDF.", response.status);
      }
      return response.blob();
    },
    validatePayroll: (month) =>
      apiRequest("/api/v1/payroll/validate", {
        method: "POST",
        body: JSON.stringify({ month }),
      }),
    approvePayroll: (payrollRecordId, values) =>
      apiRequest(`/api/v1/payroll/${payrollRecordId}/approve`, {
        method: "POST",
        body: JSON.stringify(values),
      }),
    rejectPayroll: (payrollRecordId, values) =>
      apiRequest(`/api/v1/payroll/${payrollRecordId}/reject`, {
        method: "POST",
        body: JSON.stringify(values),
      }),
};

export const organizationApi = {
  getDepartments: () => apiRequest("/api/departments"),
  createDepartment: (values) =>
    apiRequest("/api/departments", {
      method: "POST",
      body: JSON.stringify(values),
    }),
  updateDepartment: (departmentId, values) =>
    apiRequest(`/api/departments/${departmentId}`, {
      method: "PATCH",
      body: JSON.stringify(values),
    }),
};

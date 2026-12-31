// Maps backend error codes and HTTP status codes to clear, user-friendly messages (Rubric C4).

export const FRIENDLY_CODE_MESSAGES = Object.freeze({
  UNAUTHENTICATED: "Please sign in to continue.",
  FORBIDDEN: "You do not have permission to perform this action.",
  EMPLOYEE_PROFILE_REQUIRED: "Your account is not linked to an employee profile yet. Please contact HR.",
  LEAVE_DATE_CONFLICT: "These dates overlap with an existing pending or approved leave request.",
  INVALID_LEAVE_STATE: "This leave request can no longer be updated because its status has already changed.",
  ATTENDANCE_ALREADY_EXISTS: "Attendance has already been checked in for this employee today.",
  CHECK_IN_NOT_FOUND: "No check-in record was found for this employee today. Please check in first.",
  ALREADY_CHECKED_OUT: "This employee has already checked out for today.",
  SCHEDULE_OVERLAP: "This shift assignment overlaps with an existing schedule for the employee.",
  DUPLICATE_LEAVE_TYPE: "A leave type with this name already exists.",
  DUPLICATE_SCHEDULE: "A work schedule with this name already exists.",
  CONCURRENT_MODIFICATION: "Another update happened at the same time. Please refresh and try again.",
  AUTHENTICATION_NOT_CONFIGURED: "Session verification is temporarily unavailable. Please sign in again.",
  AUTHORIZATION_NOT_CONFIGURED: "Your department scope is not configured yet. Please contact your administrator.",
  INTERNAL_ERROR: "Something went wrong on our server. Please try again in a moment.",
  NETWORK_ERROR: "Unable to connect to the server. Check your connection and make sure the backend is running.",
});

export const FRIENDLY_STATUS_MESSAGES = Object.freeze({
  400: "Please check your input and try again.",
  401: "Your session has expired. Please sign in again.",
  403: "You do not have permission to perform this action.",
  404: "The requested record could not be found.",
  409: "This request conflicts with existing data. Please refresh and try again.",
  413: "The submitted data is too large. Please shorten your input and try again.",
  500: "Something went wrong on our server. Please try again in a moment.",
  503: "This service is temporarily unavailable. Please try again shortly.",
});

// Converts a failed HTTP response + parsed JSON payload into a user-friendly Error (TC-ERR-FE01 to FE03).
export function toUserFriendlyError(status, payload) {
  const code = payload?.error?.code || "REQUEST_ERROR";
  const serverMessage =
    payload?.message ||
    payload?.error?.message ||
    (typeof payload?.error === "string" ? payload.error : "");

  // Prefer mapped user-friendly copy for known codes/server errors; preserve specific 400 validation messages.
  const message =
    FRIENDLY_CODE_MESSAGES[code] ||
    (status >= 500 ? FRIENDLY_STATUS_MESSAGES[status] || FRIENDLY_STATUS_MESSAGES[500] : null) ||
    serverMessage ||
    FRIENDLY_STATUS_MESSAGES[status] ||
    "Unable to complete your request. Please try again.";

  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

// Safely unwraps the standard { success, message, data } envelope.
export function unwrapApiPayload(payload) {
  if (payload && typeof payload === "object" && Object.hasOwn(payload, "data")) {
    return payload.data;
  }
  return payload;
}

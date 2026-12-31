const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, { status, body } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

function getErrorMessage(body, status) {
  if (typeof body?.error === "string") return body.error;
  if (typeof body?.message === "string") return body.message;
  if (typeof body?.error?.details === "string") return body.error.details;
  return `Request failed (${status}).`;
}

export async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");

  let body = options.body;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && body !== null && typeof body !== "string" && !isFormData) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      body,
      headers,
      credentials: "include",
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError("Unable to reach the HRMS API. Check the API URL and server status.");
  }

  const responseText = await response.text();
  let responseBody = null;
  if (responseText) {
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      throw new ApiError(`The HRMS API returned an unreadable response (${response.status}).`, {
        status: response.status,
      });
    }
  }

  if (!response.ok) {
    throw new ApiError(getErrorMessage(responseBody, response.status), {
      status: response.status,
      body: responseBody,
    });
  }

  return responseBody;
}

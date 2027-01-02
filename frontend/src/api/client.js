// Centralize credential transport, response parsing, and safe API error messages for the UI.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

async function readResponse(response) {
  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      throw new Error("The HRMS server returned invalid JSON.");
    }
  }
  return response.text();
}

function getErrorMessage(result, status) {
  if (result && typeof result === "object") {
    if (typeof result.error === "string") return result.error;
    if (typeof result.message === "string") return result.message;
  }
  return `The HRMS request failed (${status}).`;
}

async function fetchResponse(url, options) {
  try {
    return await fetch(url, options);
  } catch {
    throw new Error("Unable to connect to the HRMS server. Check that the backend is running.");
  }
}

async function send(path, { method = "GET", token, body, headers = {} } = {}) {
  const requestHeaders = new Headers(headers);
  if (token) requestHeaders.set("Authorization", `Bearer ${token}`);
  if (body !== undefined && !(body instanceof Blob) && !(body instanceof FormData)) {
    requestHeaders.set("Content-Type", "application/json");
  }

  const response = await fetchResponse(`${API_BASE_URL}${path}`, {
    method,
    headers: requestHeaders,
    credentials: "include",
    ...(body === undefined
      ? {}
      : { body: body instanceof Blob || body instanceof FormData ? body : JSON.stringify(body) }),
  });

  const result = await readResponse(response);
  if (!response.ok) {
    const error = new Error(getErrorMessage(result, response.status));
    error.status = response.status;
    throw error;
  }
  return result;
}

export function apiRequest(path, options) {
  return send(path, options);
}

export function uploadEmployeeDocument(employeeId, file, token) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  const mimeType = file.type || {
    pdf: "application/pdf",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
  }[extension] || "application/octet-stream";
  // Send the file as binary; JSON encoding would corrupt the uploaded document.
  return send(`/api/employees/${employeeId}/documents`, {
    method: "POST",
    token,
    body: file,
    headers: {
      "Content-Type": mimeType,
      "X-File-Name": file.name,
    },
  });
}

export async function downloadEmployeeDocument(employeeId, documentId, token) {
  const response = await fetchResponse(
    `${API_BASE_URL}/api/employees/${employeeId}/documents/${documentId}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      credentials: "include",
    },
  );
  if (!response.ok) {
    let result;
    try {
      result = await response.json();
    } catch {
      result = null;
    }
    throw new Error(getErrorMessage(result, response.status));
  }
  // Preserve the response as a Blob so callers can download it without exposing a server path.
  return response.blob();
}

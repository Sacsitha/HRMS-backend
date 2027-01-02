import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, apiRequest, organizationApi, performanceApi } from "./api.js";

test("logout sends an authenticated same-origin POST", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      status: 200,
      json: async () => ({ message: "Logged out successfully." }),
    };
  };

  try {
    const response = await performanceApi.logout();
    assert.equal(response.message, "Logged out successfully.");
    assert.equal(request.url, "/api/auth/logout");
    assert.equal(request.options.method, "POST");
    assert.equal(request.options.credentials, "include");
    assert.equal(request.options.headers["content-type"], "application/json");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("logout preserves server failures for the UI to report", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 500,
    json: async () => null,
  });

  try {
    await assert.rejects(
      performanceApi.logout(),
      (error) => error instanceof ApiError
        && error.status === 500
        && error.message === "Request failed (500)",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("timed-out requests reject instead of leaving logout pending", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => {
      reject(new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });
  try {
    await assert.rejects(
      apiRequest("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({}),
        timeoutMs: 5,
        timeoutMessage: "Sign out timed out.",
      }),
      (error) => error instanceof ApiError
        && error.status === 0
        && error.message === "Sign out timed out.",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("timed-out requests finish even when fetch ignores abort", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => new Promise(() => {});

  try {
    await assert.rejects(
      apiRequest("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({}),
        timeoutMs: 5,
        timeoutMessage: "Sign out timed out.",
      }),
      (error) => error instanceof ApiError
        && error.status === 0
        && error.message === "Sign out timed out.",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("department API uses authenticated reads and writes", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ departments: [] }),
    };
  };

  try {
    await organizationApi.getDepartments();
    await organizationApi.createDepartment({ name: "People", description: "People operations" });
    await organizationApi.updateDepartment(7, { name: "People & Culture", description: "People operations" });
    assert.deepEqual(requests.map(({ url, options }) => [url, options.method, options.credentials]), [
      ["/api/departments", undefined, "include"],
      ["/api/departments", "POST", "include"],
      ["/api/departments/7", "PATCH", "include"],
    ]);
    assert.deepEqual(JSON.parse(requests[1].options.body), {
      name: "People",
      description: "People operations",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

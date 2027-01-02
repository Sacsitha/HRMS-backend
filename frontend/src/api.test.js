import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "./api.js";

describe("apiRequest", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("serializes JSON bodies and includes credentials and JSON headers", async () => {
    fetch.mockResolvedValue({
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ id: "created" }),
    });

    await expect(apiRequest("/items", {
      method: "POST",
      headers: { "X-Request-Id": "request-1" },
      body: { name: "Report" },
    })).resolves.toEqual({ id: "created" });

    expect(fetch).toHaveBeenCalledOnce();
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("/items");
    expect(options).toMatchObject({
      method: "POST",
      body: JSON.stringify({ name: "Report" }),
      credentials: "include",
    });
    expect(options.headers.get("Accept")).toBe("application/json");
    expect(options.headers.get("Content-Type")).toBe("application/json");
    expect(options.headers.get("X-Request-Id")).toBe("request-1");
  });

  it("does not add a JSON content type to FormData bodies", async () => {
    fetch.mockResolvedValue({ ok: true, status: 200, text: async () => "" });
    const body = new FormData();
    body.append("file", new Blob(["sample"]));

    await expect(apiRequest("/documents", { method: "POST", body })).resolves.toBeNull();

    const [, options] = fetch.mock.calls[0];
    expect(options.body).toBe(body);
    expect(options.headers.has("Content-Type")).toBe(false);
  });

  it("returns null for a successful empty response", async () => {
    fetch.mockResolvedValue({ ok: true, status: 204, text: async () => "" });

    await expect(apiRequest("/empty")).resolves.toBeNull();
  });

  it("preserves server error details and HTTP status", async () => {
    fetch.mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => JSON.stringify({ error: "Forbidden" }),
    });

    await expect(apiRequest("/private")).rejects.toMatchObject({
      name: "ApiError",
      message: "Forbidden",
      status: 403,
      body: { error: "Forbidden" },
    });
  });

  it("rejects unreadable response bodies with the response status", async () => {
    fetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => "<not-json>",
    });

    await expect(apiRequest("/invalid-json")).rejects.toMatchObject({
      name: "ApiError",
      message: "The HRMS API returned an unreadable response (200).",
      status: 200,
    });
  });

  it("converts network failures but preserves abort errors", async () => {
    fetch.mockRejectedValue(new TypeError("network failure"));
    await expect(apiRequest("/unreachable")).rejects.toBeInstanceOf(ApiError);
    await expect(apiRequest("/unreachable")).rejects.toMatchObject({
      message: "Unable to reach the HRMS API. Check the API URL and server status.",
    });

    const abortError = new DOMException("Aborted", "AbortError");
    fetch.mockRejectedValueOnce(abortError);
    await expect(apiRequest("/cancelled")).rejects.toBe(abortError);
  });
});

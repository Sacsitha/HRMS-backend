import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest, downloadEmployeeDocument } from "./client.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API client errors", () => {
  it("uses the server's error message and preserves the HTTP status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ error: "You do not have permission to view this employee." }),
    }));

    await expect(apiRequest("/api/employees/4"))
      .rejects.toMatchObject({
        message: "You do not have permission to view this employee.",
        status: 403,
      });
  });

  it("normalizes document download network failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));

    await expect(downloadEmployeeDocument(4, 2, "token"))
      .rejects.toThrow("Unable to connect to the HRMS server. Check that the backend is running.");
  });
});

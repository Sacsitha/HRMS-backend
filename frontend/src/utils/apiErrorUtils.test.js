// Unit tests for user-friendly error mapping & API client error handling (Rubric C2 & C4).
// Covers TC-ERR-FE01 through TC-ERR-FE05.

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  FRIENDLY_CODE_MESSAGES,
  FRIENDLY_STATUS_MESSAGES,
  toUserFriendlyError,
  unwrapApiPayload,
} from "./apiErrorUtils.js";
import { applyLeave, getLeaveTypes } from "../api/leaveAttendanceApi.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

// TC-ERR-FE01: Known backend error codes map to clear, user-friendly messages.
test("TC-ERR-FE01: toUserFriendlyError maps known domain error codes to friendly text", () => {
  const conflict = toUserFriendlyError(409, {
    success: false,
    message: "Leave dates overlap with an existing request",
    error: { code: "LEAVE_DATE_CONFLICT" },
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.code, "LEAVE_DATE_CONFLICT");
  assert.equal(conflict.message, FRIENDLY_CODE_MESSAGES.LEAVE_DATE_CONFLICT);

  const missingProfile = toUserFriendlyError(403, {
    success: false,
    error: { code: "EMPLOYEE_PROFILE_REQUIRED" },
  });
  assert.equal(missingProfile.message, FRIENDLY_CODE_MESSAGES.EMPLOYEE_PROFILE_REQUIRED);
});

// TC-ERR-FE02: 500+ errors never leak raw server details; unknown statuses fall back safely.
test("TC-ERR-FE02: toUserFriendlyError masks 500 internals and falls back on status", () => {
  const serverErr = toUserFriendlyError(500, {
    success: false,
    message: "SELECT * FROM users failed",
    error: { code: "PRISMA_CRASH" },
  });
  assert.equal(serverErr.message, FRIENDLY_STATUS_MESSAGES[500]);

  const unauthErr = toUserFriendlyError(401, null);
  assert.equal(unauthErr.message, FRIENDLY_STATUS_MESSAGES[401]);
  assert.equal(unauthErr.code, "REQUEST_ERROR");
});

// TC-ERR-FE03: Specific 400 validation messages from the backend are preserved for the user.
test("TC-ERR-FE03: toUserFriendlyError preserves helpful 400 validation messages", () => {
  const validationErr = toUserFriendlyError(400, {
    success: false,
    message: "endDate must be on or after startDate",
    error: { code: "INVALID_DATE_RANGE" },
  });
  assert.equal(validationErr.message, "endDate must be on or after startDate");
  assert.equal(validationErr.code, "INVALID_DATE_RANGE");
});

// TC-ERR-FE04: unwrapApiPayload safely unwraps null data without falling back to the outer envelope.
test("TC-ERR-FE04: unwrapApiPayload returns data even when data is null", () => {
  assert.equal(unwrapApiPayload({ success: true, message: "Cancelled", data: null }), null);
  assert.deepEqual(unwrapApiPayload({ success: true, data: [1, 2] }), [1, 2]);
});

// TC-ERR-FE05: API client handles network failures and { success: false } envelopes gracefully.
test("TC-ERR-FE05: leaveAttendanceApi handles network offline and error responses cleanly", async () => {
  globalThis.fetch = async () => {
    throw new Error("ECONNREFUSED");
  };
  await assert.rejects(getLeaveTypes(), {
    code: "NETWORK_ERROR",
    status: 0,
    message: FRIENDLY_CODE_MESSAGES.NETWORK_ERROR,
  });

  globalThis.fetch = async () => ({
    ok: false,
    status: 409,
    json: async () => ({
      success: false,
      error: { code: "LEAVE_DATE_CONFLICT" },
    }),
  });
  await assert.rejects(
    applyLeave({ leaveTypeId: 1, startDate: "2026-12-01", endDate: "2026-12-02", reason: "Trip" }),
    {
      code: "LEAVE_DATE_CONFLICT",
      status: 409,
      message: FRIENDLY_CODE_MESSAGES.LEAVE_DATE_CONFLICT,
    },
  );
});

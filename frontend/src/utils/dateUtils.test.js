// Unit tests for Leave & Attendance frontend date helpers (Rubric C2: Testing).
// Run with: node --test frontend/src/utils/dateUtils.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculateInclusiveDays,
  formatDate,
  formatDateTime,
  formatTime,
  getCurrentMonthAndYear,
  getMonthOptions,
  getTodayAttendanceStatus,
} from "./dateUtils.js";
import { DATE_FILTER_MODES } from "../config/leaveAttendanceConstants.js";

// Pure validation helper mirrored from useAttendancePeriodFilter (avoids importing React in node --test).
function validatePeriodRange({ mode, from, to }) {
  if (mode === DATE_FILTER_MODES.RANGE && from && to && to < from) {
    return "To date must be on or after From date.";
  }
  return "";
}

// TC-FE08-03: Inclusive UTC day calculation for single-day, multi-day, and leap-year ranges.
test("TC-FE08-03: calculateInclusiveDays counts start and end dates inclusively", () => {
  assert.equal(calculateInclusiveDays("2026-12-01", "2026-12-01"), 1);
  assert.equal(calculateInclusiveDays("2026-12-01", "2026-12-05"), 5);
  assert.equal(calculateInclusiveDays("2024-02-28", "2024-03-01"), 3);
});

// TC-FE08-03: Reversed, missing, or invalid dates must return null so UI shows an error.
test("TC-FE08-03: calculateInclusiveDays returns null for reversed or missing dates", () => {
  assert.equal(calculateInclusiveDays("2026-12-05", "2026-12-01"), null);
  assert.equal(calculateInclusiveDays("", "2026-12-01"), null);
  assert.equal(calculateInclusiveDays("2026-12-01", ""), null);
  assert.equal(calculateInclusiveDays("not-a-date", "2026-12-01"), null);
});

// TC-FE10-01: Date formatting handles ISO timestamps, empty values, and invalid strings safely.
test("TC-FE10-01: formatDate, formatTime, and formatDateTime handle empty and valid values", () => {
  assert.equal(formatDate(null), "—");
  assert.equal(formatDate("2026-12-28T10:30:00.000Z"), "2026-12-28");
  assert.equal(formatTime(null), "—");
  assert.equal(formatDateTime(null), "—");
  assert.ok(formatDateTime("2026-12-28T10:30:00.000Z").startsWith("2026-12-28 "));
});

// TC-FE10-01: Month dropdown provides all 12 calendar months and current UTC month/year.
test("TC-FE10-01: getMonthOptions and getCurrentMonthAndYear return valid ranges", () => {
  const options = getMonthOptions();
  assert.equal(options.length, 12);
  assert.equal(options[0].value, 1);
  assert.equal(options[11].value, 12);

  const current = getCurrentMonthAndYear();
  assert.ok(current.month >= 1 && current.month <= 12);
  assert.ok(current.year >= 2000 && current.year <= 9999);
});

// TC-FE10-06: Current attendance status shows label plus both check-in and check-out times.
test("TC-FE10-06: getTodayAttendanceStatus returns accurate label and check-in/out times for today", () => {
  const today = "2026-12-29";
  const none = getTodayAttendanceStatus([], today);
  assert.equal(none.label, "Not recorded");
  assert.equal(none.checkInTime, "—");
  assert.equal(none.checkOutTime, "—");

  const checkedIn = getTodayAttendanceStatus(
    [{ date: `${today}T00:00:00.000Z`, checkIn: `${today}T09:00:00.000Z`, checkOut: null }],
    today,
  );
  assert.equal(checkedIn.label, "Checked in");
  assert.notEqual(checkedIn.checkInTime, "—");
  assert.equal(checkedIn.checkOutTime, "—");
  assert.ok(checkedIn.detail.includes("In ") && checkedIn.detail.includes("Out —"));

  const checkedOut = getTodayAttendanceStatus(
    [
      {
        date: `${today}T00:00:00.000Z`,
        checkIn: `${today}T09:00:00.000Z`,
        checkOut: `${today}T17:30:00.000Z`,
        hoursWorked: 8.5,
      },
    ],
    today,
  );
  assert.equal(checkedOut.label, "Checked out");
  assert.notEqual(checkedOut.checkInTime, "—");
  assert.notEqual(checkedOut.checkOutTime, "—");
  assert.ok(checkedOut.detail.includes("8.50 hrs"));
});

// TC-BE17-FE01: From/To date range validation rejects reversed ranges before API calls.
test("TC-BE17-FE01: period range validation rejects reversed from/to dates", () => {
  assert.equal(
    validatePeriodRange({ mode: DATE_FILTER_MODES.RANGE, from: "2026-12-10", to: "2026-12-01" }),
    "To date must be on or after From date.",
  );
  assert.equal(
    validatePeriodRange({ mode: DATE_FILTER_MODES.RANGE, from: "2026-12-01", to: "2026-12-10" }),
    "",
  );
  assert.equal(
    validatePeriodRange({ mode: DATE_FILTER_MODES.MONTH, from: "2026-12-10", to: "2026-12-01" }),
    "",
  );
});

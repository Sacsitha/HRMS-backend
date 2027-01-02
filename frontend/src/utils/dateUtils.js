import { LEAVE_STATUS, VALIDATION_LIMITS } from "../config/leaveAttendanceConstants.js";

// Date and formatting helpers matching the backend's UTC YYYY-MM-DD rules.

// Counts both start and end dates at UTC midnight (used by FE-08 live preview, TC-FE08-03).
export function calculateInclusiveDays(startDate, endDate) {
  if (!startDate || !endDate) return null;
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const diff = Math.floor((end.getTime() - start.getTime()) / VALIDATION_LIMITS.MS_PER_DAY) + 1;
  return diff >= 1 ? diff : null;
}

export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().slice(0, 10);
}

export function formatTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.toISOString().slice(0, 10)} ${date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export function getMonthOptions() {
  return [
    { value: 1, label: "January" },
    { value: 2, label: "February" },
    { value: 3, label: "March" },
    { value: 4, label: "April" },
    { value: 5, label: "May" },
    { value: 6, label: "June" },
    { value: 7, label: "July" },
    { value: 8, label: "August" },
    { value: 9, label: "September" },
    { value: 10, label: "October" },
    { value: 11, label: "November" },
    { value: 12, label: "December" },
  ];
}

export function getCurrentMonthAndYear() {
  const now = new Date();
  return { month: now.getUTCMonth() + 1, year: now.getUTCFullYear() };
}

// Summarizes today's attendance status with check-in and check-out times (FE-10 / TC-FE10-06).
export function getTodayAttendanceStatus(
  records,
  todayIso = new Date().toISOString().slice(0, 10),
) {
  const todayRecord = Array.isArray(records)
    ? records.find((record) => formatDate(record.date) === todayIso)
    : null;

  if (!todayRecord || !todayRecord.checkIn) {
    return {
      label: "Not recorded",
      detail: "No check-in logged today",
      checkInTime: "—",
      checkOutTime: "—",
    };
  }

  const checkInTime = formatTime(todayRecord.checkIn);
  if (!todayRecord.checkOut) {
    return {
      label: "Checked in",
      detail: `In ${checkInTime} · Out —`,
      checkInTime,
      checkOutTime: "—",
    };
  }

  const checkOutTime = formatTime(todayRecord.checkOut);
  const hours = todayRecord.hoursWorked != null
    ? `${todayRecord.hoursWorked.toFixed(2)} hrs`
    : "Completed";
  return {
    label: "Checked out",
    detail: `In ${checkInTime} · Out ${checkOutTime} (${hours})`,
    checkInTime,
    checkOutTime,
  };
}

export { LEAVE_STATUS };

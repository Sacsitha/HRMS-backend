// Shared time conversions and validation bounds for Leave & Attendance (Rubric A4: No Hardcoding).
const LEAVE_ATTENDANCE_LIMITS = Object.freeze({
  MS_PER_DAY: 86400000,
  MS_PER_HOUR: 3600000,
  MIN_YEAR: 2000,
  MAX_YEAR: 9999,
  MAX_MONTH: 12,
  MAX_REASON_LENGTH: 2000,
  MAX_LEAVE_TYPE_NAME_LENGTH: 100,
  MAX_LEAVE_TYPE_DAYS: 3650,
  MAX_LEAVE_TYPE_DESCRIPTION_LENGTH: 4000
});

module.exports = LEAVE_ATTENDANCE_LIMITS;

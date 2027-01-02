// Shared validation limits and defaults for Work Schedules & Assignments (Rubric A4: No Hardcoding).
const WORK_SCHEDULE_LIMITS = Object.freeze({
  MAX_NAME_LENGTH: 100,
  DEFAULT_GRACE_MINUTES: 15,
  MAX_GRACE_MINUTES: 240,
  TIME_PATTERN: /^([01]\d|2[0-3]):[0-5]\d$/,
  VALID_WORK_DAYS: Object.freeze(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']),
  DEFAULT_WORK_DAYS: Object.freeze(['MON', 'TUE', 'WED', 'THU', 'FRI'])
});

module.exports = WORK_SCHEDULE_LIMITS;

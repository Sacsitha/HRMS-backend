const LIMITS = require('../config/leaveAttendanceLimits');
const { createError } = require('./leaveAttendanceErrors');

// Strict positive-integer check rejects partial strings like "4x" or decimals.
const parsePositiveInteger = (value, fieldName) => {
  const isValidNumber = Number.isSafeInteger(value) && value > 0;
  const isValidString = typeof value === 'string' && /^[1-9]\d*$/.test(value);

  if (!isValidNumber && !isValidString) {
    throw createError(`${fieldName} must be a positive integer`, 400, 'INVALID_INPUT');
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw createError(`${fieldName} must be a positive integer`, 400, 'INVALID_INPUT');
  }

  return parsed;
};

// Parses YYYY-MM-DD at UTC midnight and rejects rolled-over dates (e.g. Feb 30).
const parseIsoDate = (value, fieldName) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createError(`${fieldName} must be a valid YYYY-MM-DD date`, 400, 'INVALID_DATE');
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw createError(`${fieldName} must be a valid YYYY-MM-DD date`, 400, 'INVALID_DATE');
  }

  return date;
};

// Counts both start and end days (e.g. Mon to Mon = 1 day, Mon to Wed = 3 days).
const calculateInclusiveDays = (startDate, endDate) => {
  const start = startDate instanceof Date ? startDate : parseIsoDate(startDate, 'startDate');
  const end = endDate instanceof Date ? endDate : parseIsoDate(endDate, 'endDate');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw createError('Leave dates must be valid', 400, 'INVALID_DATE');
  }
  const startDay = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const endDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const days = Math.floor((endDay - startDay) / LIMITS.MS_PER_DAY) + 1;

  if (days < 1) {
    throw createError('endDate must be on or after startDate', 400, 'INVALID_DATE_RANGE');
  }

  return days;
};

const parseMonthAndYear = (query) => {
  const now = new Date();
  const month = query.month === undefined
    ? now.getUTCMonth() + 1
    : parsePositiveInteger(query.month, 'month');
  const year = query.year === undefined
    ? now.getUTCFullYear()
    : parsePositiveInteger(query.year, 'year');

  if (month > LIMITS.MAX_MONTH || year < LIMITS.MIN_YEAR || year > LIMITS.MAX_YEAR) {
    throw createError('month or year is out of range', 400, 'INVALID_DATE_RANGE');
  }

  return { month, year };
};

// Parses either optional from/to (YYYY-MM-DD) OR month/year filters (BE-17 / UC-G05).
// Rejects mixing both styles or reversed ranges.
const parseAttendanceDateFilter = (query = {}) => {
  const hasRange = query.from !== undefined || query.to !== undefined;
  const hasMonthYear = query.month !== undefined || query.year !== undefined;

  if (hasRange && hasMonthYear) {
    throw createError('Use either from/to dates or month/year, not both', 400, 'INVALID_DATE_RANGE');
  }

  if (hasRange) {
    const from = query.from === undefined ? undefined : parseIsoDate(query.from, 'from');
    const to = query.to === undefined ? undefined : parseIsoDate(query.to, 'to');
    if (from && to && to < from) {
      throw createError('to must be on or after from', 400, 'INVALID_DATE_RANGE');
    }
    return { from, to };
  }

  const { month, year } = parseMonthAndYear(query);
  return { month, year };
};

module.exports = {
  calculateInclusiveDays,
  parseAttendanceDateFilter,
  parseIsoDate,
  parseMonthAndYear,
  parsePositiveInteger
};

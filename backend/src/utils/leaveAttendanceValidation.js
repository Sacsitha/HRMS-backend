const { createError } = require('./leaveAttendanceErrors');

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

const parseIsoDate = (value, fieldName) => {
  // Round-trip validation rejects impossible dates such as February 30 instead of normalizing them.
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createError(`${fieldName} must be a valid YYYY-MM-DD date`, 400, 'INVALID_DATE');
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw createError(`${fieldName} must be a valid YYYY-MM-DD date`, 400, 'INVALID_DATE');
  }

  return date;
};

const calculateInclusiveDays = (startDate, endDate) => {
  const start = startDate instanceof Date ? startDate : parseIsoDate(startDate, 'startDate');
  const end = endDate instanceof Date ? endDate : parseIsoDate(endDate, 'endDate');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw createError('Leave dates must be valid', 400, 'INVALID_DATE');
  }
  const startDay = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const endDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const days = Math.floor((endDay - startDay) / 86400000) + 1;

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

  if (month > 12 || year < 2000 || year > 9999) {
    throw createError('month or year is out of range', 400, 'INVALID_DATE_RANGE');
  }

  return { month, year };
};

module.exports = {
  calculateInclusiveDays,
  parseIsoDate,
  parseMonthAndYear,
  parsePositiveInteger
};

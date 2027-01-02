const AppError = require("./AppError");
const MAX_DATABASE_INTEGER = 2_147_483_647;

// Reject IDs outside PostgreSQL's signed 32-bit integer range before they reach Prisma.
const isPositiveDatabaseInteger = (value) =>
  Number.isInteger(value) && value > 0 && value <= MAX_DATABASE_INTEGER;

const assertAllowedFields = (body, allowed, label = "Request") => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError(`${label} body must be an object`, 422, "VALIDATION_ERROR");
  }
  const unexpected = Object.keys(body).find((field) => !allowed.includes(field));
  if (unexpected) {
    throw new AppError(`Unexpected field: ${unexpected}`, 422, "VALIDATION_ERROR");
  }
};

const parsePositiveInteger = (value, name, statusCode = 400) => {
  const isDecimalString = typeof value === "string" && /^[1-9]\d*$/.test(value);
  const parsed = typeof value === "number" ? value : (isDecimalString ? Number(value) : NaN);
  if (!isPositiveDatabaseInteger(parsed)) {
    throw new AppError(`${name} must be a positive integer`, statusCode, "INVALID_ID");
  }
  return parsed;
};

const parseDateOnly = (value, name, statusCode = 422) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError(`${name} must be a valid date (YYYY-MM-DD)`, statusCode, "VALIDATION_ERROR");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new AppError(`${name} must be a valid date (YYYY-MM-DD)`, statusCode, "VALIDATION_ERROR");
  }
  return date;
};

const getPagination = (query) => {
  const parse = (value, fallback, name) => {
    if (value === undefined) return fallback;
    const isDecimalString = typeof value === "string" && /^[1-9]\d*$/.test(value);
    const parsed = typeof value === "number" ? value : (isDecimalString ? Number(value) : NaN);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || (name === "page" && parsed > 1_000_000)) {
      throw new AppError(`${name} must be a positive integer`, 400, "INVALID_QUERY");
    }
    return parsed;
  };
  return {
    page: parse(query.page, 1, "page"),
    limit: Math.min(parse(query.limit, 20, "limit"), 100),
  };
};

module.exports = {
  assertAllowedFields,
  isPositiveDatabaseInteger,
  parsePositiveInteger,
  parseDateOnly,
  getPagination,
};

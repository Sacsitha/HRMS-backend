const errorHandler = (err, req, res, next) => {
  const validStatusCode = Number.isInteger(err.statusCode)
    && err.statusCode >= 400
    && err.statusCode <= 599;
  const statusCode = validStatusCode ? err.statusCode : 500;
  const isExposedError = statusCode < 500 && err.expose === true;
  const message = isExposedError ? err.message : 'Internal server error';
  const code = isExposedError && typeof err.code === 'string'
    ? err.code
    : 'INTERNAL_ERROR';

  res.status(statusCode).json({
    success: false,
    message,
    error: { code }
  const prismaErrors = {
    P2002: { statusCode: 409, code: "DUPLICATE_RECORD", message: "A conflicting record already exists" },
    P2003: { statusCode: 409, code: "RELATED_RECORD_CONFLICT", message: "The record is referenced by another record" },
    P2025: { statusCode: 404, code: "RECORD_NOT_FOUND", message: "Record not found" },
    P2034: { statusCode: 409, code: "CONCURRENT_MODIFICATION", message: "The record changed concurrently; retry the request" },
  };
  const mapped = prismaErrors[err.code];
  const statusCode = err.statusCode || (mapped && mapped.statusCode) || 500;
  if (statusCode >= 500) {
    console.error("Unhandled API error", { name: err.name, code: err.code });
  }
  res.status(statusCode).json({
    success: false,
    message: statusCode === 500 ? "Internal server error" : (mapped ? mapped.message : err.message),
    error: {
      code: statusCode === 500 ? "SERVER_ERROR" : (mapped ? mapped.code : err.code || "REQUEST_ERROR"),
    },
  });
};

module.exports = errorHandler;
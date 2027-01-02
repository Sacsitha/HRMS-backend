const prismaErrors = {
  P2002: { statusCode: 409, code: "DUPLICATE_RECORD", message: "A conflicting record already exists" },
  P2003: { statusCode: 409, code: "RELATED_RECORD_CONFLICT", message: "The record is referenced by another record" },
  P2025: { statusCode: 404, code: "RECORD_NOT_FOUND", message: "Record not found" },
  P2034: { statusCode: 409, code: "CONCURRENT_MODIFICATION", message: "The record changed concurrently; retry the request" },
};

// Expose only approved client errors; database and internal details stay in server logs.
function errorHandler(err, req, res, next) {
  const mapped = prismaErrors[err.code];
  const hasValidStatusCode = Number.isInteger(err.statusCode)
    && err.statusCode >= 400
    && err.statusCode <= 599;
  const statusCode = hasValidStatusCode
    ? err.statusCode
    : mapped
      ? mapped.statusCode
      : 500;
  const isServerError = statusCode >= 500;
  const isExposedError = statusCode < 500 && err.expose === true;

  if (isServerError) {
    console.error("Unhandled API error", { name: err.name, code: err.code });
  }

  res.status(statusCode).json({
    success: false,
    message: isServerError
      ? "Internal server error"
      : mapped
        ? mapped.message
        : isExposedError
          ? err.message
          : "Request failed",
    error: {
      code: isServerError
        ? "INTERNAL_ERROR"
        : mapped
          ? mapped.code
          : isExposedError && typeof err.code === "string"
            ? err.code
            : "REQUEST_ERROR",
    },
  });
}

module.exports = errorHandler;

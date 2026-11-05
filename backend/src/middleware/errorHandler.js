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
  });
};

module.exports = errorHandler;
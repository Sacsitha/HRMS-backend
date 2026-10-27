const errorHandler = (err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  console.error(err);
  res.status(statusCode).json({
    success: false,
    message: statusCode === 500 ? "Internal server error" : err.message,
    error: {
      code: statusCode === 500 ? "SERVER_ERROR" : err.code || "REQUEST_ERROR",
    },
  });
};

module.exports = errorHandler;

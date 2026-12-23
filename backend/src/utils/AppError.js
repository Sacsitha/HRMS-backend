class AppError extends Error {
  constructor(message, statusCode = 500, code = "REQUEST_ERROR") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.expose = statusCode < 500;
  }
}

module.exports = AppError;
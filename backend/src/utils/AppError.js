class AppError extends Error {
  constructor(message, statusCode = 500, code = "REQUEST_ERROR") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    // The handler may return client messages below 500; server failures remain generic.
    this.expose = statusCode < 500;
  }
}

module.exports = AppError;
const createError = (message, statusCode, code) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.expose = statusCode < 500;
  return error;
};

module.exports = { createError };

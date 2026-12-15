// Maps known Prisma error codes to safe responses for the client
const prismaErrors = {
  P2002: { statusCode: 409, code: 'DUPLICATE_RECORD', message: 'A conflicting record already exists' },
  P2003: { statusCode: 409, code: 'RELATED_RECORD_CONFLICT', message: 'The record is referenced by another record' },
  P2025: { statusCode: 404, code: 'RECORD_NOT_FOUND', message: 'Record not found' },
  P2034: { statusCode: 409, code: 'CONCURRENT_MODIFICATION', message: 'The record changed concurrently; retry the request' }
};

const errorHandler = (err, req, res, next) => {
  const hasValidStatus = Number.isInteger(err.statusCode)
    && err.statusCode >= 400
    && err.statusCode <= 599;
  const mapped = hasValidStatus ? undefined : prismaErrors[err.code];
  const statusCode = hasValidStatus ? err.statusCode : (mapped ? mapped.statusCode : 500);

  if (statusCode >= 500) {
    console.error('Unhandled API error', { name: err.name, code: err.code });
  }

  let message = 'Internal server error';
  let code = 'INTERNAL_ERROR';

  if (mapped) {
    message = mapped.message;
    code = mapped.code;
  } else if (statusCode < 500 && err.expose !== false) {
    message = err.message;
    code = typeof err.code === 'string' ? err.code : 'REQUEST_ERROR';
  }

  res.status(statusCode).json({ success: false, message, error: { code } });
};

module.exports = errorHandler;
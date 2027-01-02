const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const app = require('../src/app');
const prisma = require('../src/config/prisma');
const leaveRequestService = require('../src/services/leaveRequest.service');
const leaveTypeService = require('../src/services/leaveType.service');
const attendanceService = require('../src/services/attendance.service');
const errorHandler = require('../src/middleware/errorHandler');
const {
  calculateInclusiveDays,
  parseIsoDate,
  parseMonthAndYear,
  parsePositiveInteger
} = require('../src/utils/leaveAttendanceValidation');
const {
  getEmployeePrincipal,
  getManagerPrincipal,
  assertCanManageEmployee
} = require('../src/utils/leaveAttendancePrincipal');

const originalMethods = [];
let server;
let baseUrl;

const replaceMethod = (target, methodName, implementation) => {
  if (!originalMethods.some((entry) => entry.target === target && entry.methodName === methodName)) {
    originalMethods.push({ target, methodName, original: target[methodName] });
  }
  target[methodName] = implementation;
};

const restoreMethods = () => {
  for (const { target, methodName, original } of originalMethods) {
    target[methodName] = original;
  }
  originalMethods.length = 0;
};

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  restoreMethods();
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test('leave and attendance APIs fail closed for spoofed user and manager headers', async () => {
  const attempts = [
    fetch(`${baseUrl}/api/v1/leave-types`, {
      headers: { 'x-user-id': '42', 'x-user-role': 'MANAGER' }
    }),
    fetch(`${baseUrl}/api/v1/leave/1/approve`, {
      method: 'PUT',
      headers: { 'x-user-id': '42', 'x-user-role': 'MANAGER' }
    }),
    fetch(`${baseUrl}/api/v1/attendance/checkin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-id': '42', 'x-user-role': 'MANAGER' },
      body: JSON.stringify({ employeeId: 7 })
    }),
    fetch(`${baseUrl}/api/v1/attendance/employee/7`, {
      headers: { 'x-user-id': '42', 'x-user-role': 'MANAGER' }
    })
  ];

  const responses = await Promise.all(attempts);
  for (const response of responses) {
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'AUTHENTICATION_NOT_CONFIGURED');
  }
});

test('bearer tokens and mismatched body IDs do not bypass the auth integration block', async () => {
  const response = await fetch(`${baseUrl}/api/v1/attendance/checkin`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer unverified-token',
      'Content-Type': 'application/json',
      'x-user-id': '11',
      'x-user-role': 'MANAGER'
    },
    body: JSON.stringify({ employeeId: 88 })
  });

  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'AUTHENTICATION_NOT_CONFIGURED');
});

test('an auth user ID is never accepted as an employee ID', () => {
  assert.throws(
    () => getEmployeePrincipal({ user: { id: 8 }, headers: { 'x-user-id': '8' } }),
    (error) => error.statusCode === 503 && error.code === 'AUTHENTICATION_NOT_CONFIGURED'
  );
  assert.throws(
    () => getEmployeePrincipal({ leaveAttendancePrincipal: { userId: 8 } }),
    (error) => error.statusCode === 503 && error.code === 'AUTHENTICATION_NOT_CONFIGURED'
  );
  assert.equal(
    getEmployeePrincipal({ leaveAttendancePrincipal: { employeeId: 32 } }).employeeId,
    32
  );
});

test('manager scope only authorizes employees explicitly assigned to that manager', () => {
  const manager = getManagerPrincipal({
    leaveAttendancePrincipal: {
      employeeId: 4,
      role: 'MANAGER',
      managedEmployeeIds: ['12', 13]
    }
  });

  assert.doesNotThrow(() => assertCanManageEmployee(manager, 12));
  assert.throws(
    () => assertCanManageEmployee(manager, 99),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN'
  );
  assert.throws(
    () => getManagerPrincipal({
      leaveAttendancePrincipal: { employeeId: 4, role: 'MANAGER' }
    }),
    (error) => error.statusCode === 503 && error.code === 'AUTHORIZATION_NOT_CONFIGURED'
  );
});

test('strict numeric and date validation rejects partial, malformed, and reversed values', () => {
  assert.equal(parsePositiveInteger('42', 'id'), 42);
  for (const value of ['4x', '1.5', '-2', '0', '']) {
    assert.throws(() => parsePositiveInteger(value, 'id'), { code: 'INVALID_INPUT' });
  }
  assert.throws(() => parseIsoDate('2026-02-30', 'startDate'), { code: 'INVALID_DATE' });
  assert.throws(() => calculateInclusiveDays('2026-05-02', '2026-05-01'), {
    code: 'INVALID_DATE_RANGE'
  });
  assert.equal(calculateInclusiveDays('2024-02-28', '2024-03-01'), 3);
  assert.deepEqual(parseMonthAndYear({ month: '2', year: '2024' }), { month: 2, year: 2024 });
  assert.throws(() => parseMonthAndYear({ month: '2x', year: '2024' }), {
    code: 'INVALID_INPUT'
  });
});

test('invalid leave ranges are rejected before overlap checks or writes', async () => {
  let overlapChecks = 0;
  let creates = 0;
  let transactions = 0;
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 2 }));
  replaceMethod(prisma.leaveType, 'findUnique', async () => ({ leaveTypeId: 1, isActive: true }));
  replaceMethod(prisma.leaveRequest, 'findFirst', async () => {
    overlapChecks += 1;
    return null;
  });
  replaceMethod(prisma.leaveRequest, 'create', async () => {
    creates += 1;
    return {};
  });
  replaceMethod(prisma, '$transaction', async () => {
    transactions += 1;
  });

  await assert.rejects(
    leaveRequestService.applyLeave(2, {
      leaveTypeId: 1,
      startDate: '2026-08-03',
      endDate: '2026-08-01',
      reason: 'Travel'
    }),
    { code: 'INVALID_DATE_RANGE' }
  );
  assert.equal(overlapChecks, 0);
  assert.equal(creates, 0);
  assert.equal(transactions, 0);
});

test('leave submission creates positive inclusive duration under serializable overlap checking', async () => {
  let transactionOptions;
  let createInput;
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 5 }));
  replaceMethod(prisma, '$transaction', async (callback, options) => {
    transactionOptions = options;
    return callback({
      leaveType: {
        findUnique: async () => ({ leaveTypeId: 1, isActive: true })
      },
      leaveRequest: {
        findFirst: async () => null,
        create: async (input) => {
          createInput = input;
          return input;
        }
      }
    });
  });

  await leaveRequestService.applyLeave(5, {
    leaveTypeId: '1',
    startDate: '2026-10-01',
    endDate: '2026-10-03',
    reason: 'Annual leave'
  });

  assert.equal(transactionOptions.isolationLevel, 'Serializable');
  assert.equal(createInput.data.totalDays, 3);
  assert.equal(createInput.data.employeeId, 5);
  assert.equal(createInput.data.status, 'PENDING');
});

test('leave balance derives positive usage from dates, not a corrupt negative totalDays value', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 3 }));
  replaceMethod(prisma.leaveType, 'findMany', async () => [
    { leaveTypeId: 1, name: 'Annual', maxDays: 20 }
  ]);
  replaceMethod(prisma.leaveRequest, 'findMany', async () => [
    {
      leaveTypeId: 1,
      totalDays: -30,
      startDate: new Date('2026-01-10T00:00:00.000Z'),
      endDate: new Date('2026-01-12T00:00:00.000Z')
    }
  ]);

  const [balance] = await leaveRequestService.getLeaveBalance(3);
  assert.equal(balance.used, 3);
  assert.equal(balance.remaining, 17);
});

test('manager cannot approve a leave request outside the verified employee scope', async () => {
  let updateCalls = 0;
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => ({
    id: 9,
    employeeId: 24,
    status: 'PENDING',
    startDate: new Date('2026-09-10T00:00:00.000Z'),
    endDate: new Date('2026-09-11T00:00:00.000Z')
  }));
  replaceMethod(prisma.leaveRequest, 'updateMany', async () => {
    updateCalls += 1;
    return { count: 1 };
  });

  await assert.rejects(
    leaveRequestService.approveLeave(9, 4, [12, 13]),
    { statusCode: 403, code: 'FORBIDDEN' }
  );
  assert.equal(updateCalls, 0);
});

test('invalid stored leave dates cannot be approved or increase a balance', async () => {
  let updateCalls = 0;
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => ({
    id: 9,
    employeeId: 12,
    status: 'PENDING',
    startDate: new Date('2026-09-10T00:00:00.000Z'),
    endDate: new Date('2026-09-08T00:00:00.000Z')
  }));
  replaceMethod(prisma.leaveRequest, 'updateMany', async () => {
    updateCalls += 1;
    return { count: 1 };
  });

  await assert.rejects(
    leaveRequestService.approveLeave(9, 4, [12]),
    { code: 'INVALID_LEAVE_RECORD' }
  );
  assert.equal(updateCalls, 0);
});

test('attendance reports are restricted to the supplied manager employee scope', async () => {
  let reportWhere;
  replaceMethod(prisma.attendance, 'findMany', async (query) => {
    reportWhere = query.where;
    return [];
  });

  await attendanceService.getAttendanceReport(10, 2026, [12, 13]);
  assert.deepEqual(reportWhere.employeeId.in, [12, 13]);
});

test('leave type updates reject unknown fields rather than forwarding them to Prisma', async () => {
  let updateCalls = 0;
  replaceMethod(prisma.leaveType, 'update', async () => {
    updateCalls += 1;
  });

  await assert.rejects(
    leaveTypeService.updateLeaveType(1, { isActive: true, name: 'Annual' }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  assert.equal(updateCalls, 0);
});

test('internal error details are not exposed by the HTTP error handler', () => {
  let responseBody;
  let responseStatus;
  const response = {
    status(status) {
      responseStatus = status;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    }
  };

  errorHandler(new Error('database connection string'), {}, response, () => {});

  assert.equal(responseStatus, 500);
  assert.equal(responseBody.message, 'Internal server error');
  assert.equal(responseBody.error.code, 'INTERNAL_ERROR');
});

test('exposes safe client errors and maps Prisma conflicts without leaking details', () => {
  const captureResponse = () => {
    const captured = {};
    return {
      captured,
      response: {
        status(status) {
          captured.status = status;
          return this;
        },
        json(body) {
          captured.body = body;
          return this;
        }
      }
    };
  };
  const validation = new Error('Invalid request body');
  validation.statusCode = 422;
  validation.code = 'VALIDATION_ERROR';
  validation.expose = true;
  const validationResult = captureResponse();

  errorHandler(validation, {}, validationResult.response, () => {});

  assert.equal(validationResult.captured.status, 422);
  assert.deepEqual(validationResult.captured.body, {
    success: false,
    message: 'Invalid request body',
    error: { code: 'VALIDATION_ERROR' }
  });

  const conflict = new Error('Sensitive database constraint details');
  conflict.code = 'P2002';
  const conflictResult = captureResponse();

  errorHandler(conflict, {}, conflictResult.response, () => {});

  assert.equal(conflictResult.captured.status, 409);
  assert.deepEqual(conflictResult.captured.body, {
    success: false,
    message: 'A conflicting record already exists',
    error: { code: 'DUPLICATE_RECORD' }
  });
});

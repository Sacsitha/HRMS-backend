const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');
const prisma = require('../src/config/prisma');
const { LEAVE_STATUS } = require('../src/config/leaveStatus');
const leaveRequestService = require('../src/services/leaveRequest.service');
const leaveTypeService = require('../src/services/leaveType.service');
const attendanceService = require('../src/services/attendance.service');
const errorHandler = require('../src/middleware/errorHandler');
const { createError } = require('../src/utils/leaveAttendanceErrors');

const originalMethods = [];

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

afterEach(() => {
  restoreMethods();
});

// --- Leave Request Service ---

// Overlapping non-rejected leave must be rejected with 409 LEAVE_DATE_CONFLICT.
test('applyLeave rejects overlapping leave dates with 409', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 5 }));
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: { findUnique: async () => ({ leaveTypeId: 1, isActive: true }) },
    leaveRequest: { findFirst: async () => ({ id: 99 }) }
  }));

  await assert.rejects(
    leaveRequestService.applyLeave(5, {
      leaveTypeId: 1,
      startDate: '2026-12-01',
      endDate: '2026-12-03',
      reason: 'Vacation'
    }),
    { statusCode: 409, code: 'LEAVE_DATE_CONFLICT' }
  );
});

// Concurrent Serializable transaction conflict (Prisma P2034) maps to 409.
test('applyLeave maps Prisma P2034 serialization conflict to 409', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 5 }));
  replaceMethod(prisma, '$transaction', async () => {
    const error = new Error('write conflict');
    error.code = 'P2034';
    throw error;
  });

  await assert.rejects(
    leaveRequestService.applyLeave(5, {
      leaveTypeId: 1,
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      reason: 'Concurrent test'
    }),
    { statusCode: 409, code: 'LEAVE_DATE_CONFLICT' }
  );
});

// Inactive leave types cannot be used for new submissions.
test('applyLeave rejects inactive or missing leave type with 404', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 5 }));
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: { findUnique: async () => ({ leaveTypeId: 2, isActive: false }) }
  }));

  await assert.rejects(
    leaveRequestService.applyLeave(5, {
      leaveTypeId: 2,
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      reason: 'Personal'
    }),
    { statusCode: 404, code: 'NOT_FOUND' }
  );
});

// Reason is required and capped at 2000 characters.
test('applyLeave rejects blank or overly long reason with 400', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 5 }));

  await assert.rejects(
    leaveRequestService.applyLeave(5, {
      leaveTypeId: 1,
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      reason: '   '
    }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    leaveRequestService.applyLeave(5, {
      leaveTypeId: 1,
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      reason: 'x'.repeat(2001)
    }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
});

// Employees can only cancel their own PENDING leave requests (soft-cancelled to preserve history).
test('cancelLeave enforces ownership and PENDING state', async () => {
  replaceMethod(prisma.employee, 'findUnique', async ({ where }) => ({ employeeId: where.employeeId }));

  // Another employee's request -> 403
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => ({
    id: 10,
    employeeId: 99,
    status: LEAVE_STATUS.PENDING
  }));
  await assert.rejects(
    leaveRequestService.cancelLeave(5, 10),
    { statusCode: 403, code: 'FORBIDDEN' }
  );

  // Already approved request -> 409
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => ({
    id: 10,
    employeeId: 5,
    status: LEAVE_STATUS.APPROVED
  }));
  await assert.rejects(
    leaveRequestService.cancelLeave(5, 10),
    { statusCode: 409, code: 'INVALID_LEAVE_STATE' }
  );

  // Already cancelled request -> 409
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => ({
    id: 10,
    employeeId: 5,
    status: LEAVE_STATUS.CANCELLED
  }));
  await assert.rejects(
    leaveRequestService.cancelLeave(5, 10),
    { statusCode: 409, code: 'INVALID_LEAVE_STATE' }
  );

  // Concurrent state change before updateMany completes -> 409
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => ({
    id: 10,
    employeeId: 5,
    status: LEAVE_STATUS.PENDING
  }));
  replaceMethod(prisma.leaveRequest, 'updateMany', async () => ({ count: 0 }));
  await assert.rejects(
    leaveRequestService.cancelLeave(5, 10),
    { statusCode: 409, code: 'INVALID_LEAVE_STATE' }
  );

  // Happy path -> soft-cancels with status CANCELLED and returns updated row
  let updateArgs;
  let callCount = 0;
  replaceMethod(prisma.leaveRequest, 'updateMany', async (args) => {
    updateArgs = args;
    return { count: 1 };
  });
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => {
    callCount += 1;
    return callCount === 1
      ? { id: 10, employeeId: 5, status: LEAVE_STATUS.PENDING }
      : { id: 10, employeeId: 5, status: LEAVE_STATUS.CANCELLED };
  });
  const cancelled = await leaveRequestService.cancelLeave(5, 10);
  assert.deepEqual(updateArgs, {
    where: { id: 10, employeeId: 5, status: LEAVE_STATUS.PENDING },
    data: { status: LEAVE_STATUS.CANCELLED }
  });
  assert.equal(cancelled.status, LEAVE_STATUS.CANCELLED);
});

// Atomic updateMany ensures two managers cannot decide the same request simultaneously.
test('approveLeave and rejectLeave update atomically and guard against race conditions', async () => {
  const pendingRequest = {
    id: 12,
    employeeId: 7,
    status: LEAVE_STATUS.PENDING,
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: new Date('2026-12-02T00:00:00.000Z')
  };

  replaceMethod(prisma.leaveRequest, 'findUnique', async () => pendingRequest);
  replaceMethod(prisma.leaveRequest, 'updateMany', async () => ({ count: 0 }));
  await assert.rejects(
    leaveRequestService.approveLeave(12, 3, [7]),
    { statusCode: 409, code: 'INVALID_LEAVE_STATE' }
  );

  let updatePayload;
  replaceMethod(prisma.leaveRequest, 'updateMany', async (args) => {
    updatePayload = args;
    return { count: 1 };
  });
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => pendingRequest);
  replaceMethod(prisma.leaveRequest, 'findMany', async () => []);

  await leaveRequestService.rejectLeave(12, 3, [7]);
  assert.equal(updatePayload.where.status, LEAVE_STATUS.PENDING);
  assert.equal(updatePayload.data.status, LEAVE_STATUS.REJECTED);
  assert.equal(updatePayload.data.totalDays, 2);
  assert.equal(updatePayload.data.reviewedBy, 3);
});

// Pending and all manager queries must restrict results to managedEmployeeIds.
test('getPendingLeaves and getAllLeaves scope queries to managedEmployeeIds', async () => {
  const seenWhere = [];
  replaceMethod(prisma.leaveRequest, 'findMany', async ({ where }) => {
    seenWhere.push(where);
    return [];
  });

  await leaveRequestService.getPendingLeaves([4, 4, 8]);
  await leaveRequestService.getAllLeaves([4, 8]);

  assert.deepEqual(seenWhere[0], { status: LEAVE_STATUS.PENDING, employeeId: { in: [4, 8] } });
  assert.deepEqual(seenWhere[1], { employeeId: { in: [4, 8] } });
});

// --- Attendance Service ---

// Duplicate check-in on the same UTC date triggers P2002 -> 409 ATTENDANCE_ALREADY_EXISTS.
test('checkIn creates a PRESENT record and maps duplicate P2002 to 409', async () => {
  let createdData;
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 6 }));
  replaceMethod(prisma.attendance, 'create', async ({ data }) => {
    createdData = data;
    return { id: 1, ...data };
  });

  const record = await attendanceService.checkIn(6);
  assert.equal(record.status, 'PRESENT');
  assert.equal(createdData.employeeId, 6);
  assert.ok(createdData.checkIn instanceof Date);

  replaceMethod(prisma.attendance, 'create', async () => {
    const error = new Error('Unique constraint failed');
    error.code = 'P2002';
    throw error;
  });
  await assert.rejects(
    attendanceService.checkIn(6),
    { statusCode: 409, code: 'ATTENDANCE_ALREADY_EXISTS' }
  );
});

// Check-out computes hoursWorked rounded to 2 decimals and guards missing/duplicate states.
test('checkOut computes hoursWorked and handles missing, duplicate, and concurrent check-outs', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 6 }));

  // No check-in today -> 404
  replaceMethod(prisma.attendance, 'findUnique', async () => null);
  await assert.rejects(
    attendanceService.checkOut(6),
    { statusCode: 404, code: 'CHECK_IN_NOT_FOUND' }
  );

  // Already checked out -> 409
  replaceMethod(prisma.attendance, 'findUnique', async () => ({
    id: 1,
    checkIn: new Date(Date.now() - 3600_000),
    checkOut: new Date()
  }));
  await assert.rejects(
    attendanceService.checkOut(6),
    { statusCode: 409, code: 'ALREADY_CHECKED_OUT' }
  );

  // Concurrent check-out race -> 409
  const twoAndHalfHoursAgo = new Date(Date.now() - 2.5 * 3600_000);
  replaceMethod(prisma.attendance, 'findUnique', async () => ({
    id: 1,
    checkIn: twoAndHalfHoursAgo,
    checkOut: null
  }));
  replaceMethod(prisma.attendance, 'updateMany', async () => ({ count: 0 }));
  await assert.rejects(
    attendanceService.checkOut(6),
    { statusCode: 409, code: 'ALREADY_CHECKED_OUT' }
  );

  // Happy path -> computes hoursWorked rounded to 2 decimals
  let updateArgs;
  replaceMethod(prisma.attendance, 'updateMany', async (args) => {
    updateArgs = args;
    return { count: 1 };
  });
  await attendanceService.checkOut(6);
  assert.deepEqual(updateArgs.where, { id: 1, checkOut: null });
  assert.ok(updateArgs.data.hoursWorked >= 2.49 && updateArgs.data.hoursWorked <= 2.51);
});

// Out-of-range month/year must be rejected before querying Prisma.
test('getMyAttendance rejects out-of-range month or year with 400', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 6 }));
  await assert.rejects(
    attendanceService.getMyAttendance(6, 13, 2026),
    { statusCode: 400, code: 'INVALID_DATE_RANGE' }
  );
  await assert.rejects(
    attendanceService.getMyAttendance(6, 5, 1999),
    { statusCode: 400, code: 'INVALID_DATE_RANGE' }
  );
});

// --- Leave Type Service ---

// Validation and duplicate-name conflict (P2002) for leave type creation.
test('createLeaveType validates fields and maps duplicate P2002 to 409', async () => {
  await assert.rejects(
    leaveTypeService.createLeaveType({ name: '  ', maxDays: 10 }, 1),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    leaveTypeService.createLeaveType({ name: 'Annual', maxDays: 0 }, 1),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    leaveTypeService.createLeaveType({ name: 'Annual', maxDays: 10, isActive: false }, 1),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );

  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      create: async () => {
        const error = new Error('Unique constraint');
        error.code = 'P2002';
        throw error;
      }
    },
    leaveTypeAudit: { create: async () => ({}) }
  }));
  await assert.rejects(
    leaveTypeService.createLeaveType({ name: 'Annual', maxDays: 14 }, 1),
    { statusCode: 409, code: 'DUPLICATE_LEAVE_TYPE' }
  );
});

// updateLeaveType rejects empty bodies and returns 404 when the record does not exist.
test('updateLeaveType rejects empty payload and returns 404 when missing', async () => {
  await assert.rejects(
    leaveTypeService.updateLeaveType(1, {}, 1),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );

  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      findUnique: async () => null
    },
    leaveTypeAudit: { create: async () => ({}) }
  }));
  await assert.rejects(
    leaveTypeService.updateLeaveType(999, { maxDays: 12 }, 1),
    { statusCode: 404, code: 'NOT_FOUND' }
  );
});

// deleteLeaveType performs a soft-delete by setting isActive to false and records an audit entry.
test('deleteLeaveType soft-deactivates instead of deleting the record', async () => {
  let capturedArgs;
  let capturedAudit;
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      findUnique: async () => ({ leaveTypeId: 3, name: 'Casual', maxDays: 7, isActive: true }),
      update: async (args) => {
        capturedArgs = args;
        return { leaveTypeId: 3, name: 'Casual', maxDays: 7, isActive: false };
      }
    },
    leaveTypeAudit: {
      create: async ({ data }) => {
        capturedAudit = data;
        return data;
      }
    }
  }));

  await leaveTypeService.deleteLeaveType(3, 9);
  assert.deepEqual(capturedArgs, {
    where: { leaveTypeId: 3 },
    data: { isActive: false }
  });
  assert.equal(capturedAudit.action, 'DEACTIVATE');
  assert.equal(capturedAudit.actorUserId, 9);
});

// --- Error Handling & createError Unit Tests (Rubric C4 / TC-ERR-BE01 to BE04) ---

const makeMockRes = () => {
  const result = { statusCode: null, body: null };
  const res = {
    status(code) {
      result.statusCode = code;
      return res;
    },
    json(payload) {
      result.body = payload;
      return res;
    }
  };
  return { res, result };
};

// TC-ERR-BE01: createError sets expose=true for 4xx and expose=false for 5xx errors.
test('TC-ERR-BE01: createError sets expose flag based on statusCode', () => {
  const clientErr = createError('Invalid date', 400, 'INVALID_DATE');
  assert.equal(clientErr.statusCode, 400);
  assert.equal(clientErr.code, 'INVALID_DATE');
  assert.equal(clientErr.expose, true);

  const serverErr = createError('Corrupt record', 500, 'INVALID_LEAVE_RECORD');
  assert.equal(serverErr.expose, false);
});

// TC-ERR-BE02: errorHandler maps Prisma P2002, P2003, P2025, and P2034 to safe 4xx responses.
test('TC-ERR-BE02: errorHandler maps known Prisma error codes to safe client responses', () => {
  const cases = [
    { code: 'P2002', status: 409, expectedCode: 'DUPLICATE_RECORD' },
    { code: 'P2003', status: 409, expectedCode: 'RELATED_RECORD_CONFLICT' },
    { code: 'P2025', status: 404, expectedCode: 'RECORD_NOT_FOUND' },
    { code: 'P2034', status: 409, expectedCode: 'CONCURRENT_MODIFICATION' }
  ];

  for (const item of cases) {
    const { res, result } = makeMockRes();
    errorHandler({ code: item.code, message: 'raw prisma internals' }, {}, res, () => {});
    assert.equal(result.statusCode, item.status);
    assert.equal(result.body.success, false);
    assert.equal(result.body.error.code, item.expectedCode);
    assert.equal(result.body.message.includes('prisma'), false);
  }
});

// TC-ERR-BE03: Unexposed 4xx errors do not leak internal messages to clients.
test('TC-ERR-BE03: errorHandler hides unexposed 4xx error messages', () => {
  const { res, result } = makeMockRes();
  errorHandler({ statusCode: 400, expose: false, message: 'secret stack' }, {}, res, () => {});
  assert.equal(result.statusCode, 400);
  assert.equal(result.body.message, 'Internal server error');
  assert.equal(result.body.error.code, 'INTERNAL_ERROR');
});

// TC-ERR-BE04: Exposed 4xx errors preserve user-facing message and code.
test('TC-ERR-BE04: errorHandler preserves exposed 4xx message and code', () => {
  const { res, result } = makeMockRes();
  errorHandler(createError('Leave dates overlap', 409, 'LEAVE_DATE_CONFLICT'), {}, res, () => {});
  assert.equal(result.statusCode, 409);
  assert.equal(result.body.success, false);
  assert.equal(result.body.message, 'Leave dates overlap');
  assert.equal(result.body.error.code, 'LEAVE_DATE_CONFLICT');
});

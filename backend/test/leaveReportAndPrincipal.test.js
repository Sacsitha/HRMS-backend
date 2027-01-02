const assert = require('node:assert/strict');
const { after, afterEach, before, test } = require('node:test');
const jwt = require('jsonwebtoken');

const JWT_SECRET = 'leave-report-principal-test-secret-32b';
process.env.JWT_SECRET = JWT_SECRET;

const app = require('../src/app');
const prisma = require('../src/config/prisma');
const ROLES = require('../src/config/roles');
const { ATTENDANCE_STATUS } = require('../src/config/attendanceStatus');
const { LEAVE_STATUS } = require('../src/config/leaveStatus');
const leaveReportService = require('../src/services/leaveReport.service');
const attachLeaveAttendancePrincipal = require('../src/middleware/leaveAttendancePrincipal');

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

const makeBearerHeader = (userId, roleNames = []) => {
  const sessionHash = userId.toString(16).padStart(64, '0');
  replaceMethod(prisma.session, 'findUnique', async ({ where }) => (
    where.sessionHash === sessionHash
      ? { userId, expiresAt: new Date(Date.now() + 60_000) }
      : null
  ));
  replaceMethod(prisma.userRole, 'findFirst', async ({ where }) => (
    roleNames.some((role) => where.role.roleName.in.includes(role))
      ? { userId }
      : null
  ));
  const token = jwt.sign(
    { sub: String(userId), sid: sessionHash },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: 60 }
  );
  return { Authorization: `Bearer ${token}` };
};

const runMiddleware = (middleware, req) => new Promise((resolve) => {
  middleware(req, {}, (err) => resolve(err));
});

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => {
  restoreMethods();
});

after(async () => {
  restoreMethods();
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

// --- leaveReport.service.js tests ---

test('leaveReport.getLeaveSummary returns totals and mapped item fields', async () => {
  const reviewedAt = new Date('2026-11-02T09:00:00.000Z');
  replaceMethod(prisma.leaveRequest, 'findMany', async () => [
    {
      id: 1,
      employeeId: 10,
      employee: { fullName: 'Ada Lovelace' },
      leaveType: { name: 'Annual' },
      reason: 'Family trip',
      startDate: new Date('2026-11-10T00:00:00.000Z'),
      endDate: new Date('2026-11-12T00:00:00.000Z'),
      status: LEAVE_STATUS.APPROVED,
      reviewer: { fullName: 'Grace Hopper' },
      reviewedAt
    },
    {
      id: 2,
      employeeId: 11,
      employee: { fullName: 'Alan Turing' },
      leaveType: { name: 'Sick' },
      reason: 'Checkup',
      startDate: new Date('2026-11-15T00:00:00.000Z'),
      endDate: new Date('2026-11-15T00:00:00.000Z'),
      status: LEAVE_STATUS.PENDING,
      reviewer: null,
      reviewedAt: null
    }
  ]);

  const result = await leaveReportService.getLeaveSummary();

  assert.deepEqual(result.totals, { PENDING: 1, APPROVED: 1, REJECTED: 0, CANCELLED: 0 });
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.items[0], {
    leaveRequestId: 1,
    employeeId: 10,
    employeeName: 'Ada Lovelace',
    leaveType: 'Annual',
    reason: 'Family trip',
    startDate: new Date('2026-11-10T00:00:00.000Z'),
    endDate: new Date('2026-11-12T00:00:00.000Z'),
    durationDays: 3,
    status: LEAVE_STATUS.APPROVED,
    reviewedBy: 'Grace Hopper',
    reviewedAt
  });
  assert.equal(result.items[1].durationDays, 1);
  assert.equal(result.items[1].reviewedBy, null);
  assert.equal(result.items[1].reviewedAt, null);
});

test('leaveReport.getLeaveSummary applies overlap date and status filters', async () => {
  let capturedWhere;
  replaceMethod(prisma.leaveRequest, 'findMany', async ({ where }) => {
    capturedWhere = where;
    return [];
  });

  const result = await leaveReportService.getLeaveSummary({
    from: '2026-10-01',
    to: '2026-10-31',
    status: LEAVE_STATUS.REJECTED
  });

  assert.deepEqual(capturedWhere, {
    status: LEAVE_STATUS.REJECTED,
    startDate: { lte: new Date('2026-10-31T00:00:00.000Z') },
    endDate: { gte: new Date('2026-10-01T00:00:00.000Z') }
  });
  assert.deepEqual(result.totals, { PENDING: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 });
  assert.deepEqual(result.items, []);
});

test('leaveReport.getLeaveSummary rejects invalid status, malformed dates, and reversed range', async () => {
  let queries = 0;
  replaceMethod(prisma.leaveRequest, 'findMany', async () => {
    queries += 1;
    return [];
  });

  await assert.rejects(
    leaveReportService.getLeaveSummary({ status: 'UNKNOWN' }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    leaveReportService.getLeaveSummary({ from: '2026-02-30' }),
    { statusCode: 400, code: 'INVALID_DATE' }
  );
  await assert.rejects(
    leaveReportService.getLeaveSummary({ from: '2026-10-10', to: '2026-10-05' }),
    { statusCode: 400, code: 'INVALID_DATE_RANGE' }
  );
  assert.equal(queries, 0);
});

test('leaveReport.getLeaveSummary sets durationDays to null for invalid stored date range', async () => {
  replaceMethod(prisma.leaveRequest, 'findMany', async () => [
    {
      id: 9,
      employeeId: 12,
      employee: { fullName: 'Margaret Hamilton' },
      leaveType: { name: 'Annual' },
      reason: 'Corrupt dates',
      startDate: new Date('2026-11-20T00:00:00.000Z'),
      endDate: new Date('2026-11-18T00:00:00.000Z'),
      status: LEAVE_STATUS.PENDING,
      reviewer: null,
      reviewedAt: null
    }
  ]);

  const result = await leaveReportService.getLeaveSummary();
  assert.equal(result.items[0].durationDays, null);
  assert.deepEqual(result.totals, { PENDING: 1, APPROVED: 0, REJECTED: 0, CANCELLED: 0 });
});

// --- attachLeaveAttendancePrincipal middleware tests ---

test('attachLeaveAttendancePrincipal rejects unauthenticated requests with 401', async () => {
  const err = await runMiddleware(attachLeaveAttendancePrincipal, {});
  assert.equal(err.statusCode, 401);
  assert.equal(err.code, 'UNAUTHENTICATED');
});

test('attachLeaveAttendancePrincipal returns 403 when user has no linked employee profile', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => null);
  const err = await runMiddleware(attachLeaveAttendancePrincipal, { auth: { userId: 7 } });
  assert.equal(err.statusCode, 403);
  assert.equal(err.code, 'EMPLOYEE_PROFILE_REQUIRED');
});

test('attachLeaveAttendancePrincipal attaches employee principal without using userId as employeeId', async () => {
  replaceMethod(prisma.employee, 'findUnique', async ({ where }) => {
    assert.equal(where.userId, 7);
    return { employeeId: 42 };
  });
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);

  const req = { auth: { userId: 7 } };
  const err = await runMiddleware(attachLeaveAttendancePrincipal, req);

  assert.equal(err, undefined);
  assert.deepEqual(req.leaveAttendancePrincipal, {
    employeeId: 42,
    role: 'EMPLOYEE',
    managedEmployeeIds: []
  });
});

test('attachLeaveAttendancePrincipal grants MANAGER role for Department Manager with empty scope until departmentId lands', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 19 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.DEPARTMENT_MANAGER } }
  ]);

  const req = { auth: { userId: 3 } };
  const err = await runMiddleware(attachLeaveAttendancePrincipal, req);

  assert.equal(err, undefined);
  assert.deepEqual(req.leaveAttendancePrincipal, {
    employeeId: 19,
    role: 'MANAGER',
    managedEmployeeIds: []
  });
});

test('attachLeaveAttendancePrincipal forwards database errors to next', async () => {
  const dbError = new Error('connection lost');
  replaceMethod(prisma.employee, 'findUnique', async () => {
    throw dbError;
  });

  const err = await runMiddleware(attachLeaveAttendancePrincipal, { auth: { userId: 5 } });
  assert.equal(err, dbError);
});

// --- /api/v1/leave-types regression tests (fixes 503 AUTHENTICATION_NOT_CONFIGURED) ---

test('any authenticated user can read leave types without needing a principal middleware', async () => {
  const headers = makeBearerHeader(20, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.leaveType, 'findMany', async () => [
    { leaveTypeId: 1, name: 'Annual', maxDays: 14, isActive: true }
  ]);
  replaceMethod(prisma.leaveType, 'findUnique', async ({ where }) => ({
    leaveTypeId: where.leaveTypeId,
    name: 'Annual',
    maxDays: 14,
    isActive: true
  }));

  const listRes = await fetch(`${baseUrl}/api/v1/leave-types`, { headers });
  const listBody = await listRes.json();
  assert.equal(listRes.status, 200);
  assert.equal(listBody.success, true);
  assert.equal(listBody.data.length, 1);

  const detailRes = await fetch(`${baseUrl}/api/v1/leave-types/1`, { headers });
  const detailBody = await detailRes.json();
  assert.equal(detailRes.status, 200);
  assert.equal(detailBody.data.name, 'Annual');
});

test('authenticated Employee cannot create leave types (403)', async () => {
  const headers = {
    ...makeBearerHeader(21, [ROLES.EMPLOYEE]),
    'Content-Type': 'application/json'
  };

  const res = await fetch(`${baseUrl}/api/v1/leave-types`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Casual', maxDays: 7 })
  });
  assert.equal(res.status, 403);
});

test('HR Manager can create leave types and System Admin can update and deactivate them', async () => {
  const hrHeaders = {
    ...makeBearerHeader(22, [ROLES.HR_MANAGER]),
    'Content-Type': 'application/json'
  };
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      create: async ({ data }) => ({ leaveTypeId: 5, ...data, isActive: true })
    },
    leaveTypeAudit: { create: async () => ({}) }
  }));

  const createRes = await fetch(`${baseUrl}/api/v1/leave-types`, {
    method: 'POST',
    headers: hrHeaders,
    body: JSON.stringify({ name: 'Study', maxDays: 5, description: 'Exam leave' })
  });
  const createBody = await createRes.json();
  assert.equal(createRes.status, 201);
  assert.equal(createBody.data.leaveTypeId, 5);

  const adminHeaders = {
    ...makeBearerHeader(23, [ROLES.SYSTEM_ADMIN]),
    'Content-Type': 'application/json'
  };
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      findUnique: async () => ({
        leaveTypeId: 5,
        name: 'Study',
        maxDays: 5,
        allowCarryForward: false,
        maxCarryForwardDays: 0,
        isActive: true
      }),
      update: async ({ where, data }) => ({
        leaveTypeId: where.leaveTypeId,
        name: 'Study',
        maxDays: 10,
        ...data
      })
    },
    leaveTypeAudit: { create: async () => ({}) }
  }));

  const updateRes = await fetch(`${baseUrl}/api/v1/leave-types/5`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ maxDays: 10 })
  });
  assert.equal(updateRes.status, 200);

  const deleteRes = await fetch(`${baseUrl}/api/v1/leave-types/5`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  assert.equal(deleteRes.status, 200);
});

// --- /api/v1/leave-reports/summary route tests ---

test('leave summary endpoint requires authentication and HR Manager role', async () => {
  const unauthRes = await fetch(`${baseUrl}/api/v1/leave-reports/summary`);
  assert.equal(unauthRes.status, 401);

  const employeeHeaders = makeBearerHeader(30, [ROLES.EMPLOYEE]);
  const forbiddenRes = await fetch(`${baseUrl}/api/v1/leave-reports/summary`, {
    headers: employeeHeaders
  });
  assert.equal(forbiddenRes.status, 403);

  const hrHeaders = makeBearerHeader(31, [ROLES.HR_MANAGER]);
  replaceMethod(prisma.leaveRequest, 'findMany', async () => []);
  const okRes = await fetch(`${baseUrl}/api/v1/leave-reports/summary`, {
    headers: hrHeaders
  });
  const okBody = await okRes.json();
  assert.equal(okRes.status, 200);
  assert.equal(okBody.success, true);
  assert.deepEqual(okBody.data, {
    totals: { PENDING: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 },
    items: []
  });
});

// --- /api/v1/leave/apply authenticated HTTP route tests (BE-14 / UC-G04) ---

// TC-BE14-01: Authenticated employee submits valid leave request -> 201 PENDING.
// Also verifies any spoofed employeeId in the body is ignored in favor of the linked Employee profile.
test('TC-BE14-01: POST /api/v1/leave/apply creates a PENDING request for the authenticated employee', async () => {
  const headers = {
    ...makeBearerHeader(40, [ROLES.EMPLOYEE]),
    'Content-Type': 'application/json'
  };
  let createdData;
  replaceMethod(prisma.employee, 'findUnique', async ({ where }) => {
    if (where.userId === 40 || where.employeeId === 77) {
      return { employeeId: 77 };
    }
    return null;
  });
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  replaceMethod(prisma, '$transaction', async (callback, options) => {
    assert.equal(options.isolationLevel, 'Serializable');
    return callback({
      leaveType: {
        findUnique: async () => ({ leaveTypeId: 1, name: 'Annual', isActive: true })
      },
      leaveRequest: {
        findFirst: async () => null,
        create: async ({ data }) => {
          createdData = data;
          return { id: 101, ...data, leaveType: { leaveTypeId: 1, name: 'Annual' } };
        }
      }
    });
  });

  const res = await fetch(`${baseUrl}/api/v1/leave/apply`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      employeeId: 999,
      leaveTypeId: 1,
      startDate: '2026-12-01',
      endDate: '2026-12-03',
      reason: 'Family trip'
    })
  });
  const body = await res.json();

  assert.equal(res.status, 201);
  assert.equal(body.success, true);
  assert.equal(body.message, 'Leave request submitted');
  assert.equal(body.data.status, LEAVE_STATUS.PENDING);
  assert.equal(body.data.totalDays, 3);
  assert.equal(createdData.employeeId, 77);
});

// TC-BE14-02: Authenticated user without a linked Employee profile cannot apply -> 403.
test('TC-BE14-02: POST /api/v1/leave/apply returns 403 when user has no linked employee profile', async () => {
  const headers = {
    ...makeBearerHeader(41, [ROLES.EMPLOYEE]),
    'Content-Type': 'application/json'
  };
  replaceMethod(prisma.employee, 'findUnique', async () => null);

  const res = await fetch(`${baseUrl}/api/v1/leave/apply`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      leaveTypeId: 1,
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      reason: 'No profile test'
    })
  });
  const body = await res.json();

  assert.equal(res.status, 403);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'EMPLOYEE_PROFILE_REQUIRED');
});

// TC-BE14-03: Reversed leave dates return 400 INVALID_DATE_RANGE over HTTP.
test('TC-BE14-03: POST /api/v1/leave/apply rejects reversed dates with 400', async () => {
  const headers = {
    ...makeBearerHeader(42, [ROLES.EMPLOYEE]),
    'Content-Type': 'application/json'
  };
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 88 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);

  const res = await fetch(`${baseUrl}/api/v1/leave/apply`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      leaveTypeId: 1,
      startDate: '2026-12-10',
      endDate: '2026-12-05',
      reason: 'Reversed dates'
    })
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'INVALID_DATE_RANGE');
});

// --- /api/v1/attendance authenticated HTTP route tests (FE-10 / UC-G05) ---

// TC-FE10-BE01: Employees cannot self-check-in; only Department Managers may record attendance.
test('TC-FE10-BE01: POST /api/v1/attendance/checkin rejects Employee role with 403', async () => {
  const headers = {
    ...makeBearerHeader(50, [ROLES.EMPLOYEE]),
    'Content-Type': 'application/json'
  };
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 50 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);

  const res = await fetch(`${baseUrl}/api/v1/attendance/checkin`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ employeeId: 50 })
  });
  const body = await res.json();

  assert.equal(res.status, 403);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'FORBIDDEN');
});

// TC-FE10-BE02: Department Manager cannot check in an employee outside their verified scope.
test('TC-FE10-BE02: POST /api/v1/attendance/checkin rejects out-of-scope manager with 403', async () => {
  const headers = {
    ...makeBearerHeader(51, [ROLES.DEPARTMENT_MANAGER]),
    'Content-Type': 'application/json'
  };
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 51 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.DEPARTMENT_MANAGER } }
  ]);

  const res = await fetch(`${baseUrl}/api/v1/attendance/checkin`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ employeeId: 999 })
  });
  const body = await res.json();

  assert.equal(res.status, 403);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'FORBIDDEN');
});

// TC-FE10-BE03: Authenticated employee retrieves only their own monthly attendance history.
test('TC-FE10-BE03: GET /api/v1/attendance/my returns records for the linked employee', async () => {
  const headers = makeBearerHeader(52, [ROLES.EMPLOYEE]);
  let capturedWhere;
  replaceMethod(prisma.employee, 'findUnique', async ({ where }) => {
    if (where.userId === 52 || where.employeeId === 102) {
      return { employeeId: 102 };
    }
    return null;
  });
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  replaceMethod(prisma.attendance, 'findMany', async ({ where }) => {
    capturedWhere = where;
    return [
      {
        id: 1,
        employeeId: 102,
        date: new Date('2026-12-29T00:00:00.000Z'),
        checkIn: new Date('2026-12-29T09:00:00.000Z'),
        checkOut: null,
        hoursWorked: null,
        status: ATTENDANCE_STATUS.PRESENT
      }
    ];
  });

  const res = await fetch(`${baseUrl}/api/v1/attendance/my?month=12&year=2026`, { headers });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(capturedWhere.employeeId, 102);
  assert.equal(body.data.length, 1);
  assert.equal(body.data[0].status, ATTENDANCE_STATUS.PRESENT);
});

// TC-FE10-BE04: Invalid month query parameter returns 400 INVALID_DATE_RANGE.
test('TC-FE10-BE04: GET /api/v1/attendance/my rejects out-of-range month with 400', async () => {
  const headers = makeBearerHeader(53, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 103 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);

  const res = await fetch(`${baseUrl}/api/v1/attendance/my?month=13&year=2026`, { headers });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'INVALID_DATE_RANGE');
});

// --- BE-17 / UC-G05: Attendance history date-range filtering & HR Manager summary ---

// TC-BE17-01: Optional from/to date-range filtering applies exact UTC gte/lte bounds.
test('TC-BE17-01: GET /api/v1/attendance/my supports from and to YYYY-MM-DD filtering', async () => {
  const headers = makeBearerHeader(60, [ROLES.EMPLOYEE]);
  let capturedWhere;
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 110 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  replaceMethod(prisma.attendance, 'findMany', async ({ where }) => {
    capturedWhere = where;
    return [];
  });

  const res = await fetch(`${baseUrl}/api/v1/attendance/my?from=2026-12-01&to=2026-12-15`, {
    headers
  });

  assert.equal(res.status, 200);
  assert.deepEqual(capturedWhere, {
    employeeId: 110,
    date: {
      gte: new Date('2026-12-01T00:00:00.000Z'),
      lte: new Date('2026-12-15T00:00:00.000Z')
    }
  });
});

// TC-BE17-02: Mixing from/to with month/year or reversed from/to returns 400 INVALID_DATE_RANGE.
test('TC-BE17-02: GET /api/v1/attendance/my rejects reversed range and mixed filters with 400', async () => {
  const headers = makeBearerHeader(61, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 111 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);

  const reversedRes = await fetch(
    `${baseUrl}/api/v1/attendance/my?from=2026-12-20&to=2026-12-10`,
    { headers }
  );
  assert.equal(reversedRes.status, 400);
  assert.equal((await reversedRes.json()).error.code, 'INVALID_DATE_RANGE');

  const mixedRes = await fetch(
    `${baseUrl}/api/v1/attendance/my?from=2026-12-01&month=12`,
    { headers }
  );
  assert.equal(mixedRes.status, 400);
  assert.equal((await mixedRes.json()).error.code, 'INVALID_DATE_RANGE');
});

// TC-BE17-03: Leap-year February month boundary spans 2024-02-01 through 2024-02-29 inclusive.
test('TC-BE17-03: GET /api/v1/attendance/my uses exact UTC month bounds for leap-year February', async () => {
  const headers = makeBearerHeader(62, [ROLES.EMPLOYEE]);
  let capturedWhere;
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 112 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  replaceMethod(prisma.attendance, 'findMany', async ({ where }) => {
    capturedWhere = where;
    return [];
  });

  const res = await fetch(`${baseUrl}/api/v1/attendance/my?month=2&year=2024`, { headers });

  assert.equal(res.status, 200);
  assert.deepEqual(capturedWhere.date, {
    gte: new Date('2024-02-01T00:00:00.000Z'),
    lte: new Date('2024-02-29T00:00:00.000Z')
  });
});

// TC-BE17-04: GET /api/v1/attendance/employee/:id rejects Employees and out-of-scope managers.
test('TC-BE17-04: GET /api/v1/attendance/employee/:id enforces Department Manager scope', async () => {
  const empHeaders = makeBearerHeader(63, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 113 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  const empRes = await fetch(`${baseUrl}/api/v1/attendance/employee/114?month=12&year=2026`, {
    headers: empHeaders
  });
  assert.equal(empRes.status, 403);

  const mgrHeaders = makeBearerHeader(64, [ROLES.DEPARTMENT_MANAGER]);
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.DEPARTMENT_MANAGER } }
  ]);
  const mgrRes = await fetch(`${baseUrl}/api/v1/attendance/employee/114?month=12&year=2026`, {
    headers: mgrHeaders
  });
  assert.equal(mgrRes.status, 403);
});

// TC-BE17-05: GET /api/v1/attendance/summary rejects unauthenticated (401) and non-HR users (403).
test('TC-BE17-05: GET /api/v1/attendance/summary requires authentication and HR Manager role', async () => {
  const unauthRes = await fetch(`${baseUrl}/api/v1/attendance/summary`);
  assert.equal(unauthRes.status, 401);

  const empHeaders = makeBearerHeader(65, [ROLES.EMPLOYEE]);
  const forbiddenRes = await fetch(`${baseUrl}/api/v1/attendance/summary`, {
    headers: empHeaders
  });
  assert.equal(forbiddenRes.status, 403);
});

// TC-BE17-06: HR Manager receives aggregated org-wide attendance summary with from/to filtering.
test('TC-BE17-06: GET /api/v1/attendance/summary aggregates per-employee totals for HR Manager', async () => {
  const hrHeaders = makeBearerHeader(66, [ROLES.HR_MANAGER]);
  let capturedWhere;
  replaceMethod(prisma.attendance, 'findMany', async ({ where }) => {
    capturedWhere = where;
    return [
      {
        employeeId: 10,
        hoursWorked: 8.25,
        employee: { fullName: 'Ada Lovelace' }
      },
      {
        employeeId: 10,
        hoursWorked: null,
        employee: { fullName: 'Ada Lovelace' }
      },
      {
        employeeId: 11,
        hoursWorked: 7.5,
        employee: { fullName: 'Alan Turing' }
      }
    ];
  });

  const res = await fetch(
    `${baseUrl}/api/v1/attendance/summary?from=2026-12-01&to=2026-12-31`,
    { headers: hrHeaders }
  );
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.deepEqual(capturedWhere, {
    date: {
      gte: new Date('2026-12-01T00:00:00.000Z'),
      lte: new Date('2026-12-31T00:00:00.000Z')
    }
  });
  assert.deepEqual(body.data.totals, {
    employeesCount: 2,
    totalRecords: 3,
    completedDays: 2,
    totalHoursWorked: 15.75
  });
  assert.deepEqual(body.data.items, [
    {
      employeeId: 10,
      employeeName: 'Ada Lovelace',
      daysRecorded: 2,
      completedDays: 1,
      totalHoursWorked: 8.25
    },
    {
      employeeId: 11,
      employeeName: 'Alan Turing',
      daysRecorded: 1,
      completedDays: 1,
      totalHoursWorked: 7.5
    }
  ]);
});

// --- Cancel Leave & Request History HTTP tests (HP-4 / TC-CL-01 to TC-CL-04) ---

// TC-CL-01: GET /api/v1/leave/my returns only the authenticated employee's own requests (incl. CANCELLED).
test('TC-CL-01: GET /api/v1/leave/my scopes history to owner and includes CANCELLED rows', async () => {
  const headers = makeBearerHeader(75, [ROLES.EMPLOYEE]);
  let capturedWhere;
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 175 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  replaceMethod(prisma.leaveRequest, 'findMany', async ({ where }) => {
    capturedWhere = where;
    return [
      { id: 1, employeeId: 175, status: LEAVE_STATUS.CANCELLED, leaveType: { name: 'Annual' } },
      { id: 2, employeeId: 175, status: LEAVE_STATUS.PENDING, leaveType: { name: 'Sick' } }
    ];
  });

  const res = await fetch(`${baseUrl}/api/v1/leave/my`, { headers });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.deepEqual(capturedWhere, { employeeId: 175 });
  assert.equal(body.data.length, 2);
  assert.equal(body.data[0].status, LEAVE_STATUS.CANCELLED);
});

// TC-CL-02: DELETE /api/v1/leave/:id soft-cancels owner's PENDING request and returns 200.
test('TC-CL-02: DELETE /api/v1/leave/:id soft-cancels owner PENDING request', async () => {
  const headers = makeBearerHeader(76, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 176 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  let callCount = 0;
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => {
    callCount += 1;
    return callCount === 1
      ? { id: 44, employeeId: 176, status: LEAVE_STATUS.PENDING }
      : { id: 44, employeeId: 176, status: LEAVE_STATUS.CANCELLED, leaveType: { name: 'Annual' } };
  });
  replaceMethod(prisma.leaveRequest, 'updateMany', async ({ where, data }) => {
    assert.deepEqual(where, { id: 44, employeeId: 176, status: LEAVE_STATUS.PENDING });
    assert.deepEqual(data, { status: LEAVE_STATUS.CANCELLED });
    return { count: 1 };
  });

  const res = await fetch(`${baseUrl}/api/v1/leave/44`, { method: 'DELETE', headers });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.status, LEAVE_STATUS.CANCELLED);
});

// TC-CL-03: DELETE /api/v1/leave/:id returns 403 for another employee's request and 404 if missing.
test('TC-CL-03: DELETE /api/v1/leave/:id rejects non-owner (403) and missing request (404)', async () => {
  const headers = makeBearerHeader(77, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 177 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);

  replaceMethod(prisma.leaveRequest, 'findUnique', async () => ({
    id: 50,
    employeeId: 999,
    status: LEAVE_STATUS.PENDING
  }));
  const forbiddenRes = await fetch(`${baseUrl}/api/v1/leave/50`, { method: 'DELETE', headers });
  assert.equal(forbiddenRes.status, 403);

  replaceMethod(prisma.leaveRequest, 'findUnique', async () => null);
  const notFoundRes = await fetch(`${baseUrl}/api/v1/leave/999`, { method: 'DELETE', headers });
  assert.equal(notFoundRes.status, 404);
});

// TC-CL-04: Overlap check excludes CANCELLED and REJECTED so cancelled dates can be re-applied.
test('TC-CL-04: applyLeave overlap query only checks PENDING and APPROVED requests', async () => {
  const headers = {
    ...makeBearerHeader(78, [ROLES.EMPLOYEE]),
    'Content-Type': 'application/json'
  };
  let capturedOverlapWhere;
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 178 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: { findUnique: async () => ({ leaveTypeId: 1, name: 'Annual', isActive: true }) },
    leaveRequest: {
      findFirst: async ({ where }) => {
        capturedOverlapWhere = where;
        return null;
      },
      create: async ({ data }) => ({ id: 88, ...data, leaveType: { leaveTypeId: 1, name: 'Annual' } })
    }
  }));

  const res = await fetch(`${baseUrl}/api/v1/leave/apply`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      leaveTypeId: 1,
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      reason: 'Re-applying after cancellation'
    })
  });

  assert.equal(res.status, 201);
  assert.deepEqual(capturedOverlapWhere.status, {
    in: [LEAVE_STATUS.PENDING, LEAVE_STATUS.APPROVED]
  });
});

// --- FE-09 / UC-G04: Manager approval queue balances & authorization tests ---

// TC-FE09-BE01: getPendingLeaves includes employeeName, remainingBalance, and projectedRemaining.
test('TC-FE09-BE01: getPendingLeaves enriches queue with employeeName and projected balance', async () => {
  const leaveRequestService = require('../src/services/leaveRequest.service');
  let queryNum = 0;
  replaceMethod(prisma.leaveRequest, 'findMany', async () => {
    queryNum += 1;
    if (queryNum === 1) {
      return [
        {
          id: 7,
          employeeId: 12,
          leaveTypeId: 1,
          status: LEAVE_STATUS.PENDING,
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2026-12-03T00:00:00.000Z'),
          totalDays: 3,
          employee: { fullName: 'Ada Lovelace' },
          leaveType: { leaveTypeId: 1, name: 'Annual', maxDays: 20, allowCarryForward: false, maxCarryForwardDays: 0 }
        }
      ];
    }
    return [
      {
        employeeId: 12,
        leaveTypeId: 1,
        startDate: new Date('2026-06-01T00:00:00.000Z'),
        endDate: new Date('2026-06-05T00:00:00.000Z')
      }
    ];
  });

  const [item] = await leaveRequestService.getPendingLeaves([12]);
  assert.equal(item.employeeName, 'Ada Lovelace');
  assert.equal(item.remainingBalance, 15);
  assert.equal(item.projectedRemaining, 12);
});

// TC-FE09-BE02: approveLeave returns updated APPROVED status and recalculated remainingBalance.
test('TC-FE09-BE02: approveLeave returns updated balance after approval', async () => {
  const leaveRequestService = require('../src/services/leaveRequest.service');
  let findCount = 0;
  replaceMethod(prisma.leaveRequest, 'findUnique', async () => {
    findCount += 1;
    if (findCount === 1) {
      return {
        id: 21,
        employeeId: 12,
        leaveTypeId: 1,
        status: LEAVE_STATUS.PENDING,
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-03T00:00:00.000Z')
      };
    }
    return {
      id: 21,
      employeeId: 12,
      leaveTypeId: 1,
      status: LEAVE_STATUS.APPROVED,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z'),
      employee: { fullName: 'Ada Lovelace' },
      leaveType: { leaveTypeId: 1, name: 'Annual', maxDays: 20, allowCarryForward: false, maxCarryForwardDays: 0 }
    };
  });
  replaceMethod(prisma.leaveRequest, 'updateMany', async () => ({ count: 1 }));
  replaceMethod(prisma.leaveRequest, 'findMany', async () => [
    {
      employeeId: 12,
      leaveTypeId: 1,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-03T00:00:00.000Z')
    }
  ]);

  const result = await leaveRequestService.approveLeave(21, 5, [12]);
  assert.equal(result.status, LEAVE_STATUS.APPROVED);
  assert.equal(result.employeeName, 'Ada Lovelace');
  assert.equal(result.remainingBalance, 17);
  assert.equal(result.projectedRemaining, null);
});

// TC-FE09-BE03: Manager leave endpoints reject Employees with 403.
test('TC-FE09-BE03: manager leave endpoints reject Employee role with 403', async () => {
  const empHeaders = makeBearerHeader(85, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 185 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);

  const pendingRes = await fetch(`${baseUrl}/api/v1/leave/pending`, { headers: empHeaders });
  assert.equal(pendingRes.status, 403);

  const approveRes = await fetch(`${baseUrl}/api/v1/leave/1/approve`, {
    method: 'PUT',
    headers: empHeaders
  });
  assert.equal(approveRes.status, 403);

  const rejectRes = await fetch(`${baseUrl}/api/v1/leave/1/reject`, {
    method: 'PUT',
    headers: empHeaders
  });
  assert.equal(rejectRes.status, 403);
});

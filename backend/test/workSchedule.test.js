// Unit and HTTP authorization tests for Work Schedules & Shift Assignments (HP-5 / UC-G05).
// Covers TC-WS-01 through TC-WS-12.

const assert = require('node:assert/strict');
const { after, afterEach, before, test } = require('node:test');
const jwt = require('jsonwebtoken');

const JWT_SECRET = 'work-schedule-test-secret-32-bytes';
process.env.JWT_SECRET = JWT_SECRET;

const app = require('../src/app');
const prisma = require('../src/config/prisma');
const ROLES = require('../src/config/roles');
const workScheduleService = require('../src/services/workSchedule.service');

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

// --- Schedule CRUD unit tests (TC-WS-01 to TC-WS-04) ---

// TC-WS-01: Creates a valid standard shift and supports overnight shifts (startTime > endTime).
test('TC-WS-01: createSchedule accepts valid day and overnight shifts with normalized workDays', async () => {
  const created = [];
  replaceMethod(prisma.workSchedule, 'create', async ({ data }) => {
    created.push(data);
    return { scheduleId: created.length, ...data, isActive: true };
  });

  await workScheduleService.createSchedule({
    name: '  Day Shift  ',
    startTime: '09:00',
    endTime: '17:00',
    graceMinutes: 10,
    workDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'mon']
  });
  await workScheduleService.createSchedule({
    name: 'Night Shift',
    startTime: '22:00',
    endTime: '06:00'
  });

  assert.equal(created[0].name, 'Day Shift');
  assert.equal(created[0].workDays, 'MON,TUE,WED,THU,FRI');
  assert.equal(created[0].graceMinutes, 10);
  assert.equal(created[1].graceMinutes, 15);
  assert.equal(created[1].workDays, 'MON,TUE,WED,THU,FRI');
});

// TC-WS-02: Rejects bad times, zero-length shifts, invalid workDays, and unsupported fields.
test('TC-WS-02: createSchedule rejects invalid fields and identical start/end times', async () => {
  await assert.rejects(
    workScheduleService.createSchedule({ name: 'Bad Time', startTime: '25:00', endTime: '17:00' }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    workScheduleService.createSchedule({ name: 'Zero', startTime: '09:00', endTime: '09:00' }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    workScheduleService.createSchedule({ name: 'Bad Days', startTime: '09:00', endTime: '17:00', workDays: ['FUNDAY'] }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    workScheduleService.createSchedule({ name: 'Hack', startTime: '09:00', endTime: '17:00', isActive: false }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
});

// TC-WS-03: Duplicate name maps P2002 -> 409; update rejects zero-length resulting window.
test('TC-WS-03: duplicate schedule returns 409 and update validates resulting shift window', async () => {
  replaceMethod(prisma.workSchedule, 'create', async () => {
    const err = new Error('Unique constraint');
    err.code = 'P2002';
    throw err;
  });
  await assert.rejects(
    workScheduleService.createSchedule({ name: 'Day Shift', startTime: '09:00', endTime: '17:00' }),
    { statusCode: 409, code: 'DUPLICATE_SCHEDULE' }
  );

  replaceMethod(prisma.workSchedule, 'findUnique', async () => ({
    scheduleId: 1,
    name: 'Day Shift',
    startTime: '09:00',
    endTime: '17:00'
  }));
  await assert.rejects(
    workScheduleService.updateSchedule(1, { endTime: '09:00' }),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
});

// TC-WS-04: deleteSchedule soft-deactivates via isActive = false instead of deleting rows.
test('TC-WS-04: deleteSchedule soft-deactivates the schedule', async () => {
  let capturedArgs;
  replaceMethod(prisma.workSchedule, 'update', async (args) => {
    capturedArgs = args;
    return { scheduleId: 2, isActive: false };
  });

  await workScheduleService.deleteSchedule(2);
  assert.deepEqual(capturedArgs, { where: { scheduleId: 2 }, data: { isActive: false } });
});

// --- Effective-dated assignments & overlap validation (TC-WS-05 to TC-WS-09) ---

// TC-WS-05: Creates a valid assignment inside a Serializable transaction (supports open-ended).
test('TC-WS-05: assignSchedule creates effective-dated assignment under Serializable isolation', async () => {
  let txOptions;
  let capturedWhere;
  let createdData;
  replaceMethod(prisma, '$transaction', async (callback, options) => {
    txOptions = options;
    return callback({
      employee: { findUnique: async () => ({ employeeId: 10 }) },
      workSchedule: { findUnique: async () => ({ scheduleId: 1, isActive: true }) },
      scheduleAssignment: {
        findFirst: async ({ where }) => {
          capturedWhere = where;
          return null;
        },
        create: async ({ data }) => {
          createdData = data;
          return { assignmentId: 5, ...data };
        }
      }
    });
  });

  const assignment = await workScheduleService.assignSchedule({
    employeeId: 10,
    scheduleId: 1,
    effectiveFrom: '2026-01-01',
    effectiveTo: null
  });

  assert.equal(txOptions.isolationLevel, 'Serializable');
  assert.equal(assignment.assignmentId, 5);
  assert.equal(createdData.effectiveTo, null);
  assert.deepEqual(capturedWhere, {
    employeeId: 10,
    AND: [{ OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date('2026-01-01T00:00:00.000Z') } }] }]
  });
});

// TC-WS-06: Overlapping assignment (bounded or open-ended) returns 409 SCHEDULE_OVERLAP.
test('TC-WS-06: assignSchedule rejects overlapping assignments with 409 SCHEDULE_OVERLAP', async () => {
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    employee: { findUnique: async () => ({ employeeId: 10 }) },
    workSchedule: { findUnique: async () => ({ scheduleId: 2, isActive: true }) },
    scheduleAssignment: {
      findFirst: async () => ({ assignmentId: 1 })
    }
  }));

  await assert.rejects(
    workScheduleService.assignSchedule({
      employeeId: 10,
      scheduleId: 2,
      effectiveFrom: '2026-06-01',
      effectiveTo: '2026-12-31'
    }),
    { statusCode: 409, code: 'SCHEDULE_OVERLAP' }
  );
});

// TC-WS-07: Reversed effective date range rejected (400); concurrent P2034 maps to 409.
test('TC-WS-07: assignSchedule rejects reversed range and maps P2034 conflict to 409', async () => {
  await assert.rejects(
    workScheduleService.assignSchedule({
      employeeId: 10,
      scheduleId: 1,
      effectiveFrom: '2026-07-10',
      effectiveTo: '2026-07-01'
    }),
    { statusCode: 400, code: 'INVALID_DATE_RANGE' }
  );

  replaceMethod(prisma, '$transaction', async () => {
    const err = new Error('Serialization conflict');
    err.code = 'P2034';
    throw err;
  });
  await assert.rejects(
    workScheduleService.assignSchedule({
      employeeId: 10,
      scheduleId: 1,
      effectiveFrom: '2026-07-01',
      effectiveTo: '2026-07-31'
    }),
    { statusCode: 409, code: 'SCHEDULE_OVERLAP' }
  );
});

// TC-WS-08: Inactive schedule or missing employee returns 404 NOT_FOUND.
test('TC-WS-08: assignSchedule rejects missing employee or inactive schedule with 404', async () => {
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    employee: { findUnique: async () => ({ employeeId: 10 }) },
    workSchedule: { findUnique: async () => ({ scheduleId: 3, isActive: false }) }
  }));

  await assert.rejects(
    workScheduleService.assignSchedule({
      employeeId: 10,
      scheduleId: 3,
      effectiveFrom: '2026-08-01'
    }),
    { statusCode: 404, code: 'NOT_FOUND' }
  );
});

// TC-WS-09: getEffectiveSchedule queries the single assignment covering the target UTC date.
test('TC-WS-09: getEffectiveSchedule resolves the single shift applicable on a given date', async () => {
  let capturedWhere;
  replaceMethod(prisma.scheduleAssignment, 'findFirst', async ({ where }) => {
    capturedWhere = where;
    return { assignmentId: 7, schedule: { name: 'Day Shift', startTime: '09:00', endTime: '17:00' } };
  });

  const result = await workScheduleService.getEffectiveSchedule(10, '2026-12-29');
  assert.equal(result.schedule.name, 'Day Shift');
  assert.deepEqual(capturedWhere, {
    employeeId: 10,
    effectiveFrom: { lte: new Date('2026-12-29T00:00:00.000Z') },
    OR: [
      { effectiveTo: null },
      { effectiveTo: { gte: new Date('2026-12-29T00:00:00.000Z') } }
    ]
  });
});

// --- HTTP authorization & routing tests (TC-WS-10 to TC-WS-12) ---

// TC-WS-10: Unauthenticated requests return 401; authenticated Employees can read schedules.
test('TC-WS-10: GET /api/v1/work-schedules requires auth and allows Employee reads', async () => {
  const unauthRes = await fetch(`${baseUrl}/api/v1/work-schedules`);
  assert.equal(unauthRes.status, 401);

  const empHeaders = makeBearerHeader(70, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.workSchedule, 'findMany', async () => [
    { scheduleId: 1, name: 'Day Shift', startTime: '09:00', endTime: '17:00' }
  ]);
  const res = await fetch(`${baseUrl}/api/v1/work-schedules`, { headers: empHeaders });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.length, 1);
});

// TC-WS-11: Employees cannot create schedules or assign shifts (403).
test('TC-WS-11: POST /api/v1/work-schedules and /assignments reject Employee role with 403', async () => {
  const empHeaders = {
    ...makeBearerHeader(71, [ROLES.EMPLOYEE]),
    'Content-Type': 'application/json'
  };

  const schedRes = await fetch(`${baseUrl}/api/v1/work-schedules`, {
    method: 'POST',
    headers: empHeaders,
    body: JSON.stringify({ name: 'Sneaky', startTime: '09:00', endTime: '17:00' })
  });
  assert.equal(schedRes.status, 403);

  const assignRes = await fetch(`${baseUrl}/api/v1/work-schedules/assignments`, {
    method: 'POST',
    headers: empHeaders,
    body: JSON.stringify({ employeeId: 10, scheduleId: 1, effectiveFrom: '2026-01-01' })
  });
  assert.equal(assignRes.status, 403);
});

// TC-WS-12: HR Officer, HR Manager, and System Admin can create schedules (201).
test('TC-WS-12: HR Officer, HR Manager, and System Admin can create work schedules', async () => {
  replaceMethod(prisma.workSchedule, 'create', async ({ data }) => ({
    scheduleId: 9,
    ...data,
    isActive: true
  }));

  for (const [idx, role] of [ROLES.HR_OFFICER, ROLES.HR_MANAGER, ROLES.SYSTEM_ADMIN].entries()) {
    const headers = {
      ...makeBearerHeader(80 + idx, [role]),
      'Content-Type': 'application/json'
    };
    const res = await fetch(`${baseUrl}/api/v1/work-schedules`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `Shift ${idx}`, startTime: '08:30', endTime: '16:30' })
    });
    assert.equal(res.status, 201);
  }
});

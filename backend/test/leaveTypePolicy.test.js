// Unit & HTTP tests for Leave Types, Carry-Forward Entitlements, and Audit Trail (HP-4 / UC-G04).
// Covers TC-LT-01 through TC-LT-10.

const assert = require('node:assert/strict');
const { after, afterEach, before, test } = require('node:test');
const jwt = require('jsonwebtoken');

const JWT_SECRET = 'leave-type-policy-test-secret-32-b';
process.env.JWT_SECRET = JWT_SECRET;

const app = require('../src/app');
const prisma = require('../src/config/prisma');
const ROLES = require('../src/config/roles');
const leaveTypeService = require('../src/services/leaveType.service');
const leaveRequestService = require('../src/services/leaveRequest.service');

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

// --- Policy CRUD & Audit Trail Tests (TC-LT-01 to TC-LT-04, TC-LT-09) ---

// TC-LT-01: Creates leave type with carry-forward policy and logs atomic CREATE audit entry.
test('TC-LT-01: createLeaveType saves carry-forward fields and records CREATE audit', async () => {
  let capturedAudit;
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      create: async ({ data }) => ({ leaveTypeId: 1, ...data, isActive: true })
    },
    leaveTypeAudit: {
      create: async ({ data }) => {
        capturedAudit = data;
        return data;
      }
    }
  }));

  const created = await leaveTypeService.createLeaveType({
    name: 'Annual Leave',
    maxDays: 20,
    allowCarryForward: true,
    maxCarryForwardDays: 5
  }, 44);

  assert.equal(created.allowCarryForward, true);
  assert.equal(created.maxCarryForwardDays, 5);
  assert.equal(capturedAudit.action, 'CREATE');
  assert.equal(capturedAudit.actorUserId, 44);
  assert.equal(capturedAudit.oldValues, null);
  assert.equal(capturedAudit.newValues.maxCarryForwardDays, 5);
});

// TC-LT-02: Invalid carry-forward rules rejected with 400 INVALID_INPUT.
test('TC-LT-02: createLeaveType rejects inconsistent carry-forward configuration', async () => {
  await assert.rejects(
    leaveTypeService.createLeaveType({
      name: 'Sick',
      maxDays: 10,
      allowCarryForward: false,
      maxCarryForwardDays: 3
    }, 1),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    leaveTypeService.createLeaveType({
      name: 'Bonus',
      maxDays: 5,
      allowCarryForward: true,
      maxCarryForwardDays: 8
    }, 1),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
  await assert.rejects(
    leaveTypeService.createLeaveType({
      name: 'Bad',
      maxDays: 10,
      allowCarryForward: 'yes'
    }, 1),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );
});

// TC-LT-03: Update validates combined policy and records oldValues/newValues in UPDATE audit.
test('TC-LT-03: updateLeaveType checks resulting carry-forward cap and writes UPDATE audit', async () => {
  const existing = {
    leaveTypeId: 2,
    name: 'Annual',
    maxDays: 20,
    description: null,
    allowCarryForward: true,
    maxCarryForwardDays: 10,
    isActive: true
  };
  let capturedAudit;

  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      findUnique: async () => existing,
      update: async ({ data }) => ({ ...existing, ...data })
    },
    leaveTypeAudit: {
      create: async ({ data }) => {
        capturedAudit = data;
        return data;
      }
    }
  }));

  await assert.rejects(
    leaveTypeService.updateLeaveType(2, { maxDays: 8 }, 55),
    { statusCode: 400, code: 'INVALID_INPUT' }
  );

  await leaveTypeService.updateLeaveType(2, { maxDays: 25, maxCarryForwardDays: 7 }, 55);
  assert.equal(capturedAudit.action, 'UPDATE');
  assert.equal(capturedAudit.actorUserId, 55);
  assert.equal(capturedAudit.oldValues.maxDays, 20);
  assert.equal(capturedAudit.newValues.maxDays, 25);
  assert.equal(capturedAudit.newValues.maxCarryForwardDays, 7);
});

// TC-LT-04: Audit write failure aborts transaction (no silent unaudited change).
test('TC-LT-04: audit failure propagates out of the transaction', async () => {
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      create: async ({ data }) => ({ leaveTypeId: 3, ...data, isActive: true })
    },
    leaveTypeAudit: {
      create: async () => {
        throw new Error('audit storage offline');
      }
    }
  }));

  await assert.rejects(
    leaveTypeService.createLeaveType({ name: 'Study', maxDays: 5 }, 7),
    /audit storage offline/
  );
});

// --- Annual Entitlement & Carry-Forward Balance Tests (TC-LT-05 to TC-LT-07) ---

// TC-LT-05: Year-scoped balance splits a cross-year Dec 30 -> Jan 2 leave accurately.
test('TC-LT-05: getLeaveBalance splits cross-year approved leave between prior and target year', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 10 }));
  replaceMethod(prisma.leaveType, 'findMany', async () => [
    {
      leaveTypeId: 1,
      name: 'Annual',
      maxDays: 20,
      allowCarryForward: false,
      maxCarryForwardDays: 0
    }
  ]);
  replaceMethod(prisma.leaveRequest, 'findMany', async () => [
    {
      leaveTypeId: 1,
      startDate: new Date('2025-12-30T00:00:00.000Z'),
      endDate: new Date('2026-01-02T00:00:00.000Z')
    }
  ]);

  const [balance2026] = await leaveRequestService.getLeaveBalance(10, 2026);
  assert.equal(balance2026.year, 2026);
  assert.equal(balance2026.used, 2);
  assert.equal(balance2026.carriedForward, 0);
  assert.equal(balance2026.totalEntitlement, 20);
  assert.equal(balance2026.remaining, 18);
});

// TC-LT-06: Carry-forward rolls over unused prior-year days capped at maxCarryForwardDays.
test('TC-LT-06: getLeaveBalance applies capped carry-forward from prior year remaining balance', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 11 }));
  replaceMethod(prisma.leaveType, 'findMany', async () => [
    {
      leaveTypeId: 1,
      name: 'Annual',
      maxDays: 14,
      allowCarryForward: true,
      maxCarryForwardDays: 5
    }
  ]);
  replaceMethod(prisma.leaveRequest, 'findMany', async () => [
    // 2025 usage: 11 days -> 3 remaining (below cap 5 -> carry 3)
    {
      leaveTypeId: 1,
      startDate: new Date('2025-07-01T00:00:00.000Z'),
      endDate: new Date('2025-07-11T00:00:00.000Z')
    },
    // 2026 usage: 4 days
    {
      leaveTypeId: 1,
      startDate: new Date('2026-03-01T00:00:00.000Z'),
      endDate: new Date('2026-03-04T00:00:00.000Z')
    }
  ]);

  const [balance] = await leaveRequestService.getLeaveBalance(11, 2026);
  assert.equal(balance.carriedForward, 3);
  assert.equal(balance.totalEntitlement, 17);
  assert.equal(balance.used, 4);
  assert.equal(balance.remaining, 13);
});

// TC-LT-07: Carry-forward is capped when prior-year unused balance exceeds maxCarryForwardDays.
test('TC-LT-07: getLeaveBalance caps carry-forward at maxCarryForwardDays', async () => {
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 12 }));
  replaceMethod(prisma.leaveType, 'findMany', async () => [
    {
      leaveTypeId: 1,
      name: 'Annual',
      maxDays: 14,
      allowCarryForward: true,
      maxCarryForwardDays: 5
    }
  ]);
  replaceMethod(prisma.leaveRequest, 'findMany', async () => []);

  const [balance] = await leaveRequestService.getLeaveBalance(12, 2026);
  assert.equal(balance.carriedForward, 5);
  assert.equal(balance.totalEntitlement, 19);
  assert.equal(balance.remaining, 19);
});

// --- HTTP RBAC & Audit Read Tests (TC-LT-08 to TC-LT-10) ---

// TC-LT-08: HR Officer can create leave types and read audit history; Employee gets 403.
test('TC-LT-08: HR Officer can manage leave types and read audits while Employee gets 403', async () => {
  const officerHeaders = {
    ...makeBearerHeader(90, [ROLES.HR_OFFICER]),
    'Content-Type': 'application/json'
  };
  replaceMethod(prisma, '$transaction', async (callback) => callback({
    leaveType: {
      create: async ({ data }) => ({ leaveTypeId: 15, ...data, isActive: true })
    },
    leaveTypeAudit: { create: async () => ({}) }
  }));

  const createRes = await fetch(`${baseUrl}/api/v1/leave-types`, {
    method: 'POST',
    headers: officerHeaders,
    body: JSON.stringify({
      name: 'Bereavement',
      maxDays: 5,
      allowCarryForward: false,
      maxCarryForwardDays: 0
    })
  });
  assert.equal(createRes.status, 201);

  replaceMethod(prisma.leaveTypeAudit, 'findMany', async () => [
    { auditId: 1, leaveTypeId: 15, actorUserId: 90, action: 'CREATE' }
  ]);
  const auditRes = await fetch(`${baseUrl}/api/v1/leave-types/15/audits`, {
    headers: officerHeaders
  });
  assert.equal(auditRes.status, 200);
  assert.equal((await auditRes.json()).data[0].action, 'CREATE');

  const empHeaders = makeBearerHeader(91, [ROLES.EMPLOYEE]);
  const forbiddenAuditRes = await fetch(`${baseUrl}/api/v1/leave-types/15/audits`, {
    headers: empHeaders
  });
  assert.equal(forbiddenAuditRes.status, 403);
});

// TC-LT-09: GET /api/v1/leave/balance supports optional ?year=YYYY and rejects invalid year.
test('TC-LT-09: GET /api/v1/leave/balance supports ?year= and rejects out-of-range year', async () => {
  const headers = makeBearerHeader(92, [ROLES.EMPLOYEE]);
  replaceMethod(prisma.employee, 'findUnique', async () => ({ employeeId: 92 }));
  replaceMethod(prisma.userRole, 'findMany', async () => [
    { role: { roleName: ROLES.EMPLOYEE } }
  ]);
  replaceMethod(prisma.leaveType, 'findMany', async () => []);
  replaceMethod(prisma.leaveRequest, 'findMany', async () => []);

  const okRes = await fetch(`${baseUrl}/api/v1/leave/balance?year=2026`, { headers });
  assert.equal(okRes.status, 200);

  const badRes = await fetch(`${baseUrl}/api/v1/leave/balance?year=1999`, { headers });
  assert.equal(badRes.status, 400);
  assert.equal((await badRes.json()).error.code, 'INVALID_DATE_RANGE');
});

// TC-LT-10: Unauthenticated access to leave type audit endpoint returns 401.
test('TC-LT-10: GET /api/v1/leave-types/:id/audits requires authentication', async () => {
  const res = await fetch(`${baseUrl}/api/v1/leave-types/1/audits`);
  assert.equal(res.status, 401);
});

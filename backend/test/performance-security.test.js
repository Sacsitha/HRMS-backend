const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const jwtSecret = "performance-test-secret-with-more-than-thirty-two-bytes";
process.env.JWT_SECRET = jwtSecret;
const app = require("../src/app");
const prisma = require("../src/config/prisma");
const { ROLE_PERMISSIONS } = require("../src/config/rolePermissions");
const {
  resolvePerformancePrincipal,
  requirePerformanceAuthentication,
  requirePerformancePermission,
  assertEmployeeAccess,
} = require("../src/middleware/performanceAuthorization");

const requestMiddleware = (middleware, req) => new Promise((resolve) => {
  middleware(req, {}, (error) => resolve(error || null));
});

test("performance routes reject unauthenticated requests and client identity spoofing", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const requests = [
    ["GET", "/api/v1/performance-goals?employeeId=1"],
    ["POST", "/api/v1/performance-goals"],
    ["GET", "/api/v1/performance-goals/employee/1"],
    ["GET", "/api/v1/performance-goals/1"],
    ["PATCH", "/api/v1/performance-goals/1"],
    ["PATCH", "/api/v1/performance-goals/1/status"],
    ["PATCH", "/api/v1/performance-goals/1/progress"],
    ["GET", "/api/v1/performance-evaluations?employeeId=1"],
    ["POST", "/api/v1/performance-evaluations"],
    ["GET", "/api/v1/performance-evaluations/1"],
    ["GET", "/api/v1/performance-evaluations/1/feedbacks"],
    ["PATCH", "/api/v1/performance-evaluations/1"],
    ["POST", "/api/v1/performance-evaluations/1/submit"],
    ["DELETE", "/api/v1/performance-evaluations/1"],
    ["GET", "/api/v1/performance-feedbacks?employeeId=1"],
    ["POST", "/api/v1/performance-feedbacks"],
    ["GET", "/api/v1/performance-feedbacks/1"],
    ["PATCH", "/api/v1/performance-feedbacks/1"],
    ["DELETE", "/api/v1/performance-feedbacks/1"],
    ["GET", "/api/v1/performance-history/employee/1"],
    ["GET", "/api/v1/performance-history/employee/1/evaluations/1"],
    ["GET", "/api/v1/performance-history/me"],
    ["GET", "/api/v1/performance-context"],
    ["GET", "/api/v1/performance-evaluations/team"],
    ["PATCH", "/api/v1/performance-management/employees/1/manager"],
  ];

  for (const [method, path] of requests) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        "x-user-id": "1",
        "x-employee-id": "1",
        "x-role": "Admin",
      },
      body: ["POST", "PATCH"].includes(method)
        ? JSON.stringify({ userId: 1, employeeId: 1, role: "Admin", givenBy: 1 })
        : undefined,
    });
    const body = await response.json();
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal(typeof body.error, "string");
  }
});

test("authentication rejects unverified principals and permission checks default deny", async () => {
  const invalid = await requestMiddleware(requirePerformanceAuthentication, {
    auth: { verified: false, userId: 2, permissions: ["performance:goals:read"] },
  });
  assert.equal(invalid.statusCode, 401);

  const req = {
    auth: { verified: true, userId: 2, employeeId: 2, employeeIds: [7], permissions: [] },
  };
  assert.equal(await requestMiddleware(requirePerformanceAuthentication, req), null);
  const denied = await requestMiddleware(
    requirePerformancePermission("performance:goals:read"),
    req
  );
  assert.equal(denied.statusCode, 403);
});

test("performance roles map to the selected read and write permissions", async () => {
  const originalUserLookup = prisma.user.findUnique;
  const originalEmployeeList = prisma.employee.findMany;
  try {
    for (const roleName of ["System Admin", "HR Manager", "HR Officer"]) {
      prisma.user.findUnique = async () => ({
        employee: { employeeId: 7, fullName: "Jordan Lee" },
        roles: [{ role: { roleName } }],
      });
      const req = { auth: { userId: 12, sessionHash: "session-hash" } };
      const error = await requestMiddleware(resolvePerformancePrincipal, req);

      assert.equal(error, null);
      assert.equal(req.auth.verified, true);
      assert.equal(req.auth.allEmployees, roleName !== "System Admin");
      assert.equal(req.auth.employeeId, 7);
      assert.equal(req.auth.employeeName, "Jordan Lee");
      assert.deepEqual(req.auth.permissions, ROLE_PERMISSIONS[roleName]);
      assert.equal(await requestMiddleware(requirePerformanceAuthentication, req), null);
    }

    prisma.user.findUnique = async () => ({
      employee: { employeeId: 7 },
      roles: [{ role: { roleName: "Department Manager" } }],
    });
    prisma.employee.findMany = async ({ where }) => (
      where.managerId === 7 ? [{ employeeId: 8 }] : []
    );
    const managerRequest = { auth: { userId: 12, managerId: 99 } };
    const managerError = await requestMiddleware(resolvePerformancePrincipal, managerRequest);
    assert.equal(managerError, null);
    assert.equal(managerRequest.auth.allEmployees, false);
    assert.deepEqual(managerRequest.auth.employeeIds, [7, 8]);

    const officerPermissions = ROLE_PERMISSIONS["HR Officer"];
    assert.ok(officerPermissions.includes("performance:goals:read"));
    assert.ok(officerPermissions.includes("performance:evaluations:read"));
    assert.ok(officerPermissions.includes("performance:feedback:read"));
    assert.ok(officerPermissions.includes("performance:history:read"));
    assert.equal(officerPermissions.some((permission) => permission.endsWith(":write")), false);
    assert.equal(officerPermissions.some((permission) => permission.endsWith(":admin")), false);
    assert.equal(ROLE_PERMISSIONS["System Admin"].some((permission) => permission.startsWith("performance:")), false);
  } finally {
    prisma.user.findUnique = originalUserLookup;
    prisma.employee.findMany = originalEmployeeList;
  }
});

test("Department Manager scope contains database direct reports, not client-supplied relationships", async () => {
  const originalUserLookup = prisma.user.findUnique;
  const originalEmployeeList = prisma.employee.findMany;
  try {
    prisma.user.findUnique = async () => ({
      employee: { employeeId: 7 },
      roles: [{ role: { roleName: "Department Manager" } }],
    });
    prisma.employee.findMany = async ({ where }) => (
      where.managerId === 7 ? [{ employeeId: 8 }] : []
    );
    const req = {
      auth: { userId: 12 },
      body: { employeeId: 9, managerId: 9, directReports: [9] },
    };
    assert.equal(await requestMiddleware(resolvePerformancePrincipal, req), null);
    await requestMiddleware(requirePerformanceAuthentication, req);
    assert.doesNotThrow(() => assertEmployeeAccess(req, 8, "performance:evaluations:read"));
    assert.throws(
      () => assertEmployeeAccess(req, 9, "performance:evaluations:read"),
      { statusCode: 403 }
    );
  } finally {
    prisma.user.findUnique = originalUserLookup;
    prisma.employee.findMany = originalEmployeeList;
  }
});

test("an authenticated HR Officer can read performance data but cannot write it", async () => {
  const originalSessionLookup = prisma.session.findUnique;
  const originalUserLookup = prisma.user.findUnique;
  const originalEmployeeLookup = prisma.employee.findUnique;
  const originalGoalFindMany = prisma.performanceGoal.findMany;
  const originalGoalCount = prisma.performanceGoal.count;
  const sessionHash = "e".repeat(64);
  let server;

  try {
    prisma.session.findUnique = async ({ where }) =>
      where.sessionHash === sessionHash
        ? { userId: 12, expiresAt: new Date(Date.now() + 60_000) }
        : null;
    prisma.user.findUnique = async () => ({
      employee: { employeeId: 7 },
      roles: [{ role: { roleName: "HR Officer" } }],
    });
    prisma.employee.findUnique = async () => ({ employeeId: 7 });
    prisma.performanceGoal.findMany = async () => [];
    prisma.performanceGoal.count = async () => 0;

    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ sub: "12", sid: sessionHash }, jwtSecret, {
      algorithm: "HS256",
      expiresIn: "5m",
    });
    const headers = {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    };

    const readResponse = await fetch(
      `${baseUrl}/api/v1/performance-goals?employeeId=7`,
      { headers },
    );
    assert.equal(readResponse.status, 200);
    assert.deepEqual((await readResponse.json()).data.items, []);

    const writeResponse = await fetch(`${baseUrl}/api/v1/performance-goals`, {
      method: "POST",
      headers,
      body: JSON.stringify({ employeeId: 7 }),
    });
    assert.equal(writeResponse.status, 403);
    assert.equal((await writeResponse.json()).error.code, "FORBIDDEN");
  } finally {
    prisma.session.findUnique = originalSessionLookup;
    prisma.user.findUnique = originalUserLookup;
    prisma.employee.findUnique = originalEmployeeLookup;
    prisma.performanceGoal.findMany = originalGoalFindMany;
    prisma.performanceGoal.count = originalGoalCount;
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  }
});

test("resource authorization ignores client identity and requires server-provided scope", async () => {
  const req = {
    auth: {
      verified: true,
      userId: 2,
      employeeId: 2,
      employeeIds: [8],
      permissions: ["performance:goals:read"],
    },
    body: { employeeId: 7, userId: 2, role: "Admin" },
  };
  await requestMiddleware(requirePerformanceAuthentication, req);
  assert.throws(
    () => assertEmployeeAccess(req, req.body.employeeId, "performance:goals:read"),
    (error) => error.statusCode === 403
  );
});

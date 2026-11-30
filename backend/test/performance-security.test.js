const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../src/app");
const {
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
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal((await response.json()).error.code, "UNAUTHENTICATED");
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

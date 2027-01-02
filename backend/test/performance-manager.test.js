const test = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../src/config/prisma");
const { ROLE_PERMISSIONS } = require("../src/config/rolePermissions");
const { assignEmployeeManager } = require("../src/controllers/performanceManager.controller");

const invoke = async (handler, req) => {
  const result = { statusCode: 200, body: undefined, error: undefined };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  await handler(req, res, (error) => { result.error = error; });
  return result;
};

const withTransaction = async (transaction, run) => {
  const original = prisma.$transaction;
  prisma.$transaction = transaction;
  try {
    await run();
  } finally {
    prisma.$transaction = original;
  }
};

test("only HR Manager receives permission to change manager assignments", () => {
  assert.ok(ROLE_PERMISSIONS["HR Manager"].includes("performance:manager:assign"));
  assert.equal(ROLE_PERMISSIONS["Department Manager"].includes("performance:manager:assign"), false);
  assert.equal(ROLE_PERMISSIONS["HR Officer"].includes("performance:manager:assign"), false);
  assert.equal(ROLE_PERMISSIONS["System Admin"].includes("performance:manager:assign"), false);
});

test("HR Manager assignment validates direct manager role, active state, self-assignment, and cycles", async () => {
  let updatedData;
  const records = new Map([
    [10, { employeeId: 10, isActive: true, managerId: null }],
    [2, {
      employeeId: 2,
      isActive: true,
      managerId: null,
      user: { roles: [{ role: { roleName: "Department Manager" } }] },
    }],
  ]);
  const tx = {
    employee: {
      findUnique: async ({ where }) => records.get(where.employeeId) ?? null,
      update: async ({ where, data }) => {
        updatedData = data;
        const updated = { employeeId: where.employeeId, ...data };
        records.set(where.employeeId, updated);
        return updated;
      },
    },
  };
  await withTransaction(async (callback) => callback(tx), async () => {
    const success = await invoke(assignEmployeeManager, {
      params: { employeeId: "10" },
      body: { managerId: 2 },
    });
    assert.equal(success.statusCode, 200);
    assert.equal(updatedData.managerId, 2);

    const selfAssignment = await invoke(assignEmployeeManager, {
      params: { employeeId: "10" },
      body: { managerId: 10 },
    });
    assert.equal(selfAssignment.error.code, "INVALID_MANAGER_ASSIGNMENT");

    records.set(3, {
      employeeId: 3,
      isActive: true,
      managerId: null,
      user: { roles: [{ role: { roleName: "Employee" } }] },
    });
    const invalidRole = await invoke(assignEmployeeManager, {
      params: { employeeId: "10" },
      body: { managerId: 3 },
    });
    assert.equal(invalidRole.error.code, "INVALID_MANAGER_ASSIGNMENT");

    records.set(4, {
      employeeId: 4,
      isActive: false,
      managerId: null,
      user: { roles: [{ role: { roleName: "Department Manager" } }] },
    });
    const inactive = await invoke(assignEmployeeManager, {
      params: { employeeId: "10" },
      body: { managerId: 4 },
    });
    assert.equal(inactive.error.code, "INVALID_MANAGER_ASSIGNMENT");

    records.set(2, {
      ...records.get(2),
      managerId: 10,
    });
    const loop = await invoke(assignEmployeeManager, {
      params: { employeeId: "10" },
      body: { managerId: 2 },
    });
    assert.equal(loop.error.code, "MANAGER_LOOP");
  });
});

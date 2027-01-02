const test = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../src/config/prisma");
const {
  createDepartment,
  updateDepartment,
} = require("../src/controllers/organizationController");

const invoke = async (handler, req) => {
  const result = { statusCode: 200, body: undefined };
  const res = {
    status(statusCode) {
      result.statusCode = statusCode;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
  await handler(req, res);
  return result;
};

test("department creation persists the supplied description", async () => {
  const originalFindFirst = prisma.department.findFirst;
  const originalTransaction = prisma.$transaction;
  let createdData;
  prisma.department.findFirst = async () => null;
  prisma.$transaction = async (callback) => callback({
    department: {
      create: async ({ data }) => {
        createdData = data;
        return { departmentId: 12, ...data };
      },
    },
    securityAudit: { create: async () => undefined },
  });

  try {
    const result = await invoke(createDepartment, {
      body: { name: "People", description: "People operations" },
      auth: { userId: 3 },
    });
    assert.equal(result.statusCode, 201);
    assert.deepEqual(createdData, { name: "People", description: "People operations" });
    assert.equal(result.body.department.description, "People operations");
  } finally {
    prisma.department.findFirst = originalFindFirst;
    prisma.$transaction = originalTransaction;
  }
});

test("department description updates do not require a name change", async () => {
  const originalFindUnique = prisma.department.findUnique;
  const originalFindFirst = prisma.department.findFirst;
  const originalTransaction = prisma.$transaction;
  let updatedData;
  prisma.department.findUnique = async () => ({
    departmentId: 12,
    name: "People",
    description: null,
  });
  prisma.department.findFirst = async ({ where }) => {
    assert.deepEqual(where, { departmentId: 12, deletedAt: null });
    return {
      departmentId: 12,
      name: "People",
      description: null,
    };
  };
  prisma.$transaction = async (callback) => callback({
    department: {
      update: async ({ data }) => {
        updatedData = data;
        return { departmentId: 12, name: "People", ...data };
      },
    },
    securityAudit: { create: async () => undefined },
  });

  try {
    const result = await invoke(updateDepartment, {
      params: { departmentId: "12" },
      body: { description: "People operations" },
      auth: { userId: 3 },
    });
    assert.equal(result.statusCode, 200);
    assert.deepEqual(updatedData, { description: "People operations" });
    assert.equal(result.body.department.description, "People operations");
  } finally {
    prisma.department.findUnique = originalFindUnique;
    prisma.department.findFirst = originalFindFirst;
    prisma.$transaction = originalTransaction;
  }
});

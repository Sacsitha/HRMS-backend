const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { ROLE_PERMISSIONS } = require("../src/config/rolePermissions");
const {
    getManagedEmployeeWhere,
    isManagerNameMatch
} = require("../src/utils/employeeManagerAccess");

let assignedManagerName = "Morgan Manager";
let listedEmployeeWhere;
let countedEmployeeWhere;
const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);
require.cache[prismaModulePath].exports = {
    userRole: {
        async findFirst({ where }) {
            if (where.role.roleName.in?.includes("Department Manager")) return { userId: 10 };
            return null;
        }
    },
    employee: {
        async findFirst({ where }) {
            return where.userId === 10 ? { fullName: "Morgan Manager" } : null;
        },
        async findUnique() {
            return {
                userId: 25,
                employmentRecords: [{ managerName: assignedManagerName }]
            };
        },
        async findMany({ where }) {
            listedEmployeeWhere = where;
            return [];
        },
        async count({ where }) {
            countedEmployeeWhere = where;
            return 0;
        }
    }
};

const middlewarePath = require.resolve("../src/middleware/authorizeEmployeeAccess");
delete require.cache[middlewarePath];
const authorizeEmployeeAccess = require(middlewarePath);
const { listEmployees } = require("../src/controllers/employeeController");

after(() => {
    require.cache[prismaModulePath].exports = originalPrisma;
    delete require.cache[middlewarePath];
});

function runEmployeeAccessMiddleware() {
    let statusCode;
    let responseBody;
    let nextCalled = false;
    const req = { auth: { userId: 10 }, params: { employeeId: "25" } };
    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(body) {
            responseBody = body;
            return this;
        }
    };
    return authorizeEmployeeAccess(req, res, () => { nextCalled = true; }).then(() => ({
        statusCode,
        responseBody,
        nextCalled
    }));
}

test("Department Managers can read and update employees but cannot create or delete them", () => {
    const permissions = ROLE_PERMISSIONS["Department Manager"];
    assert.ok(permissions.includes("employees:read"));
    assert.ok(permissions.includes("employees:update"));
    assert.ok(!permissions.includes("employees:create"));
    assert.ok(!permissions.includes("employees:delete"));
    assert.ok(permissions.includes("departments:read"));
    assert.ok(!permissions.includes("departments:manage"));
    assert.ok(permissions.includes("positions:read"));
    assert.ok(!permissions.includes("positions:manage"));
});

test("managed employee filters match only current employment assigned to the manager", () => {
    assert.deepEqual(getManagedEmployeeWhere("Team Manager"), {
        employmentRecords: {
            some: {
                endDate: null,
                managerName: { equals: "Team Manager", mode: "insensitive" }
            }
        }
    });
});

test("manager assignment matching ignores case and surrounding whitespace", () => {
    assert.equal(isManagerNameMatch(" Team Manager ", "team manager"), true);
    assert.equal(isManagerNameMatch("Team Manager", "Another Manager"), false);
    assert.equal(isManagerNameMatch("", "Team Manager"), false);
});

test("Department Managers can access current employees assigned to them", async () => {
    assignedManagerName = "morgan manager ";
    const result = await runEmployeeAccessMiddleware();

    assert.equal(result.nextCalled, true);
    assert.equal(result.statusCode, undefined);
});

test("Department Managers cannot access employees assigned to another manager", async () => {
    assignedManagerName = "Another Manager";
    const result = await runEmployeeAccessMiddleware();

    assert.equal(result.nextCalled, false);
    assert.equal(result.statusCode, 403);
    assignedManagerName = "Morgan Manager";
});

test("Department Manager directory queries are scoped to active direct reports", async () => {
    const response = {
        statusCode: undefined,
        body: undefined,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };

    await listEmployees({ auth: { userId: 10 }, query: {} }, response);

    const expectedScope = getManagedEmployeeWhere("Morgan Manager");
    assert.deepEqual(listedEmployeeWhere.employmentRecords, expectedScope.employmentRecords);
    assert.deepEqual(countedEmployeeWhere.employmentRecords, expectedScope.employmentRecords);
    assert.equal(response.statusCode, 200);
});

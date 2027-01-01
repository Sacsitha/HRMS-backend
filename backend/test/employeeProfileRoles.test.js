const assert = require("node:assert/strict");
const { after, test } = require("node:test");

const prismaModulePath = require.resolve("../src/config/prisma");
const originalPrisma = require(prismaModulePath);
let requestedQuery;

require.cache[prismaModulePath].exports = {
    employee: {
        async findUnique(query) {
            requestedQuery = query;
            return {
                employeeId: 12,
                fullName: "Taylor Employee",
                email: "taylor@example.test",
                phone: "+94770000000",
                department: { name: "Operations" },
                position: { name: "Department Manager" },
                user: {
                    roles: [
                        { role: { roleName: "Department Manager" } },
                        { role: { roleName: "Employee" } }
                    ]
                }
            };
        }
    }
};
delete require.cache[require.resolve("../src/controllers/employeeController")];
const { getOwnProfile } = require("../src/controllers/employeeController");

after(() => {
    require.cache[prismaModulePath].exports = originalPrisma;
});

test("returns exact assigned role names in the authenticated employee profile", async () => {
    let statusCode;
    let responseBody;
    const response = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(body) {
            responseBody = body;
            return this;
        }
    };

    await getOwnProfile({ auth: { userId: 12 } }, response);

    assert.equal(statusCode, 200);
    assert.deepEqual(responseBody.employee.roles, ["Department Manager", "Employee"]);
    assert.equal("user" in responseBody.employee, false);
    assert.deepEqual(requestedQuery.where, { userId: 12 });
    assert.deepEqual(
        requestedQuery.select.user.select.roles.select.role.select,
        { roleName: true }
    );
});

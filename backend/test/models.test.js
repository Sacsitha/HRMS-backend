const assert = require("node:assert/strict");
const { test } = require("node:test");
const createModels = require("../src/models/createModels");

function createMockClient(label, calls) {
    return new Proxy({}, {
        get(_target, entity) {
            if (entity === "$transaction") {
                return async (callback, options) => {
                    calls.push({ label, entity, options });
                    return callback(createMockClient("transaction", calls));
                };
            }

            return new Proxy({}, {
                get(_delegate, operation) {
                    return async (query) => {
                        calls.push({ label, entity, operation, query });
                        return { label, entity, operation, query };
                    };
                }
            });
        }
    });
}

test("repositories bind transaction work to transaction-scoped entity access", async () => {
    const calls = [];
    const models = createModels(createMockClient("root", calls));
    const options = { isolationLevel: "Serializable" };

    await models.withTransaction(async (transactionModels) => {
        await transactionModels.employee.update({
            where: { employeeId: 7 },
            data: { isActive: false }
        });
    }, options);

    assert.deepEqual(calls, [
        { label: "root", entity: "$transaction", options },
        {
            label: "transaction",
            entity: "employee",
            operation: "update",
            query: {
                where: { employeeId: 7 },
                data: { isActive: false }
            }
        }
    ]);
    assert.equal(models.$transaction, undefined);
    assert.equal(models.employee.findUnique, undefined);
});

test("domain repositories translate employee and leave/attendance operations into persistence queries", async () => {
    const calls = [];
    const models = createModels(createMockClient("root", calls));
    const start = new Date("2026-06-01T00:00:00.000Z");
    const end = new Date("2026-06-30T00:00:00.000Z");

    await models.employee.findByEmployeeId(23);
    await models.leaveRequest.findOverlapping(23, start, end);
    await models.leaveRequest.createPending({
        employeeId: 23,
        leaveTypeId: 4,
        startDate: start,
        endDate: end,
        totalDays: 30,
        reason: "Annual leave"
    });
    await models.attendance.listBetween({
        employeeIds: [23, 24],
        start,
        end
    });

    assert.deepEqual(calls, [
        {
            label: "root",
            entity: "employee",
            operation: "findUnique",
            query: { where: { employeeId: 23 } }
        },
        {
            label: "root",
            entity: "leaveRequest",
            operation: "findFirst",
            query: {
                where: {
                    employeeId: 23,
                    status: { not: "REJECTED" },
                    startDate: { lte: end },
                    endDate: { gte: start }
                }
            }
        },
        {
            label: "root",
            entity: "leaveRequest",
            operation: "create",
            query: {
                data: {
                    employeeId: 23,
                    leaveTypeId: 4,
                    startDate: start,
                    endDate: end,
                    totalDays: 30,
                    reason: "Annual leave",
                    status: "PENDING"
                },
                include: { leaveType: true }
            }
        },
        {
            label: "root",
            entity: "attendance",
            operation: "findMany",
            query: {
                where: {
                    date: { gte: start, lte: end },
                    employeeId: { in: [23, 24] }
                },
                orderBy: [{ employeeId: "asc" }, { date: "desc" }]
            }
        }
    ]);
});

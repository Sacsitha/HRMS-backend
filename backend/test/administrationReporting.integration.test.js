const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { PrismaClient } = require("@prisma/client");

const databaseUrl = process.env.HRMS_TEST_DATABASE_URL;
let prisma;

const isLocalTestDatabase = (value) => {
    if (!value) {
        return false;
    }

    try {
        const parsed = new URL(value);
        const databaseName = decodeURIComponent(parsed.pathname.slice(1));
        return ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
            && databaseName.toLowerCase().endsWith("_test");
    } catch (error) {
        if (error instanceof TypeError || error instanceof URIError) {
            return false;
        }
        throw error;
    }
};

after(async () => {
    if (prisma) {
        await prisma.$disconnect();
    }
});

test("queries Administration and Reporting models on an isolated local PostgreSQL database", async (context) => {
    if (!databaseUrl) {
        context.skip("Set HRMS_TEST_DATABASE_URL to an isolated local *_test database.");
        return;
    }
    assert.ok(
        isLocalTestDatabase(databaseUrl),
        "HRMS_TEST_DATABASE_URL must point to a local database whose name ends in _test."
    );

    prisma = new PrismaClient({
        datasources: { db: { url: databaseUrl } }
    });

    try {
        const [employeeCount, vacancies, applications, leaveRequests, users] =
            await Promise.all([
                prisma.employee.count(),
                prisma.jobVacancy.groupBy({
                    by: ["status"],
                    _count: { _all: true }
                }),
                prisma.jobApplication.groupBy({
                    by: ["status"],
                    _count: { _all: true }
                }),
                prisma.leaveRequest.groupBy({
                    by: ["status"],
                    _count: { _all: true }
                }),
                prisma.user.findMany({
                    select: {
                        userId: true,
                        email: true,
                        userRoles: {
                            select: {
                                role: {
                                    select: {
                                        roleId: true,
                                        roleName: true,
                                        description: true
                                    }
                                }
                            }
                        }
                    },
                    orderBy: { userId: "asc" },
                    take: 1
                })
            ]);

        assert.equal(typeof employeeCount, "number");
        assert.ok(Array.isArray(vacancies));
        assert.ok(Array.isArray(applications));
        assert.ok(Array.isArray(leaveRequests));
        assert.ok(Array.isArray(users));

        const filteredApplications = await prisma.jobApplication.findMany({
            where: {
                vacancy: { is: { departmentId: 1 } },
                applicationDate: {
                    gte: new Date("2026-01-01T00:00:00.000Z"),
                    lte: new Date("2026-12-31T23:59:59.999Z")
                }
            },
            select: {
                applicationId: true,
                candidateId: true,
                vacancyId: true,
                applicationDate: true,
                status: true
            },
            orderBy: { applicationId: "asc" },
            skip: 0,
            take: 10
        });
        assert.ok(Array.isArray(filteredApplications));
    } catch (error) {
        throw new Error(
            `Isolated PostgreSQL integration query failed (${error.code || error.name || "unknown"}).`
        );
    }
});

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { PrismaClient } = require("@prisma/client");

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test("database foreign keys reject invalid references", { skip: !testDatabaseUrl }, async () => {
    const prisma = new PrismaClient({
        datasources: { db: { url: testDatabaseUrl } }
    });

    try {
        await assert.rejects(
            prisma.$executeRaw`INSERT INTO "job_vacancies" ("department_id", "job_title") VALUES (${-999999}, 'invalid FK test')`,
            (error) => error.code === "P2010" && error.meta?.code === "23503"
        );
    } finally {
        await prisma.$disconnect();
    }
});

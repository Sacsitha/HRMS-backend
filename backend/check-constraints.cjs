const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.$queryRaw`
    SELECT
      conrelid::regclass::text AS table_name,
      conname,
      contype
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conrelid::regclass::text IN
      ('employees', 'users', 'sessions', 'otp_challenges')
    ORDER BY 1, 2
  `;
  console.table(rows);
}

main().catch(console.error).finally(() => prisma.$disconnect());

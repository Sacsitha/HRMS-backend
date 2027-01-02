const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const result = await prisma.$queryRaw`
    SELECT tablename, indexname
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename IN ('employees', 'users', 'sessions', 'otp_challenges')
    ORDER BY tablename, indexname
  `;
  console.table(result);

  const constraints = await prisma.$queryRaw`
    SELECT conrelid::regclass AS table_name, conname, contype
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
      AND conrelid::regclass::text IN ('employees', 'users', 'sessions', 'otp_challenges')
    ORDER BY 1, 2
  `;
  console.table(constraints);
}

main().catch(console.error).finally(() => prisma.$disconnect());

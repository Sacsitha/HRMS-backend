const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const columns = await prisma.$queryRaw`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name IN ('employees', 'users', 'sessions', 'otp_challenges')
    ORDER BY table_name, ordinal_position
  `;

  console.log("\nDATABASE COLUMNS:");
  console.table(columns);

  const migrations = await prisma.$queryRaw`
    SELECT migration_name, finished_at, rolled_back_at
    FROM _prisma_migrations
    ORDER BY started_at
  `;

  console.log("\nMIGRATION STATUS:");
  console.table(migrations);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

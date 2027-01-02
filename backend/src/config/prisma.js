const { PrismaClient } = require("@prisma/client");

// Reuse one client instance so feature modules share the configured connection pool.
const prisma = new PrismaClient();

module.exports = prisma;
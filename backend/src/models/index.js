const prisma = require("../config/prisma");
const createModels = require("./createModels");

// Feature layers depend on repositories rather than importing Prisma directly.
module.exports = createModels(prisma);

require("dotenv").config();

const { getSettings } = require("./src/config/settings");
const settings = getSettings();

const app = require("./src/app");
const prisma = require("./src/config/prisma");

async function startServer() {
    try {
        await prisma.$connect();

        app.listen(settings.port, () => {
            console.log(`Server running on port ${settings.port} with PostgreSQL`);
        });
    } catch (error) {
        console.error("Unable to start the server:", error.message);
        process.exit(1);
    }
}

startServer();
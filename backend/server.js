require("dotenv").config();

const app = require("./src/app");
const prisma = require("./src/config/prisma");

const PORT = process.env.PORT || 5000;

async function startServer() {
    try {
        await prisma.$connect();

        app.listen(PORT, () => {
            console.log(`Server running on port ${PORT} with PostgreSQL`);
        });
    } catch (error) {
        console.error("Unable to connect to PostgreSQL:", error.message);
        process.exit(1);
    }
}

startServer();
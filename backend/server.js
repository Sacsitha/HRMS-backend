require("dotenv").config();

const { getSettings } = require("./src/config/settings");
const settings = getSettings();
const useLocalOtpConsole = process.env.OTP_DELIVERY_MODE === "console";
if (useLocalOtpConsole && process.env.NODE_ENV !== "development") {
    throw new Error("Console OTP delivery is only allowed in development.");
}

const app = require("./src/app");
const prisma = require("./src/config/prisma");

// Bind only the development OTP-console mode to loopback; all other modes use the configured listener.
async function startServer() {
    try {
        await prisma.$connect();

        const onListening = () => {
            console.log(`Server running on port ${settings.port} with PostgreSQL`);
        };
        if (useLocalOtpConsole) {
            app.listen(settings.port, "localhost", onListening);
        } else {
            app.listen(settings.port, onListening);
        }
    } catch (error) {
        console.error("Unable to start the server:", error.message);
        process.exit(1);
    }
}

startServer();
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const healthRoutes = require("./routes/health.routes");
const legacyAuthRoutes = require("./routes/auth.routes");
const employeeRoutes = require("./routes/employeeRoutes");
const employeeRecordRoutes = require("./routes/employeeRecordRoutes");
const organizationRoutes = require("./routes/organizationRoutes");
const authRoutes = require("./routes/authRoutes");

const app = express();

app.use(express.json({ limit: "1mb" }));
app.use(cors({
    origin: process.env.CORS_ORIGIN || false,
    credentials: true
}));
app.use(cookieParser());
app.use("/", healthRoutes);
app.use("/api", legacyAuthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/employees", employeeRecordRoutes);
app.use("/api", organizationRoutes);

app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
});

app.use((error, req, res, next) => {
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({ error: "Invalid JSON request body" });
    }
    if (error.type === "entity.too.large") {
        return res.status(413).json({ error: "Request body is too large" });
    }

    console.error("Unhandled request error:", error);
    return res.status(500).json({ error: "Internal server error" });
});

module.exports = app;
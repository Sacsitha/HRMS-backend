
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const authRoutes = require("./routes/authRoutes");
const roleRoutes = require("./routes/roleRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const reportRoutes = require("./routes/reportRoutes");

const app = express();

app.use(express.json());
app.use(cors({
    origin: process.env.CORS_ORIGIN || false,
    credentials: true
}));
app.use(cookieParser());

app.use("/api/auth", authRoutes);
app.use("/api/v1", roleRoutes);
app.use("/api/v1", dashboardRoutes);
app.use("/api/v1", reportRoutes);

app.get("/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "HRMS backend is healthy"
    });
});

app.get("/", (req, res) => {
    res.json({
        message: "HRMS API is running"
    });
});

module.exports = app;

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const employeeRoutes = require("./routes/employeeRoutes");
const authRoutes = require("./routes/authRoutes");

const app = express();

app.use(express.json());
app.use(cors({
    origin: process.env.CORS_ORIGIN || false,
    credentials: true
}));
app.use(cookieParser());

app.get("/", (req, res) => {
    res.json({
        message: "HRMS API is running"
    });
});

app.use("/api/employees", employeeRoutes);
app.use("/api/auth", authRoutes);

module.exports = app;
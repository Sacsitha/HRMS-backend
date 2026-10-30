
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const roleRoutes = require("./routes/roleRoutes");

const app = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());

app.use("/api/v1", roleRoutes);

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

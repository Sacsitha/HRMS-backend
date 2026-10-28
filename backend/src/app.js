const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const applicationRoutes = require("./routes/applicationRoutes");

const app = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());

app.use("/api/v1/job-applications", applicationRoutes);

app.get("/", (req, res) => {
    res.json({
        message: "HRMS API is running"
    });
});

module.exports = app;
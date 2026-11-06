const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const vacancyRoutes = require("./routes/vacancyRoutes");
const applicationRoutes = require("./routes/applicationRoutes");
const interviewRoutes = require("./routes/interviewRoutes");

const app = express();

app.use(express.json({ limit: "32kb" }));
app.use(cors());
app.use(cookieParser());

app.use("/api/v1/job-vacancies", vacancyRoutes);
app.use("/api/v1/job-applications", applicationRoutes);
app.use("/api/v1/interviews", interviewRoutes);

app.get("/", (req, res) => {
    res.json({
        message: "HRMS API is running"
    });
});

app.use((error, req, res, next) => {
    if (error instanceof SyntaxError && error.status === 400 && error.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            error: {
                code: "INVALID_JSON",
                message: "Request body contains invalid JSON"
            }
        });
    }

    if (error.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            error: {
                code: "REQUEST_TOO_LARGE",
                message: "Request body exceeds the 32kb limit"
            }
        });
    }

    console.error("Unhandled API error:", error);
    return res.status(500).json({
        success: false,
        error: {
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred"
        }
    });
});

module.exports = app;

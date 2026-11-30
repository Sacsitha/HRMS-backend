const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const applicationRoutes = require("./routes/applicationRoutes");
const interviewRoutes = require("./routes/interviewRoutes");

const healthRoutes = require("./routes/health.routes");
const performanceGoalRoutes = require("./routes/performanceGoal.routes");
const performanceEvaluationRoutes = require("./routes/performanceEvaluation.routes");
const performanceFeedbackRoutes = require("./routes/performanceFeedback.routes");
const performanceHistoryRoutes = require("./routes/performanceHistory.routes");
const errorHandler = require("./middleware/errorHandler");
const authRoutes = require("./routes/auth.routes");


const app = express();

app.use(express.json({ limit: "1mb" }));
app.use(cors());
app.use(cookieParser());
app.use("/", healthRoutes);
app.use("/api/v1/performance-goals", performanceGoalRoutes);
app.use("/api/v1/performance-evaluations", performanceEvaluationRoutes);
app.use("/api/v1/performance-feedbacks", performanceFeedbackRoutes);
app.use("/api/v1/performance-history", performanceHistoryRoutes);

app.use("/api/v1/job-applications", applicationRoutes);
app.use("/api/v1/interviews", interviewRoutes);
app.use(errorHandler);
app.use("/api", authRoutes);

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
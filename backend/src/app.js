const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

// Middleware
const errorHandler = require("./middleware/errorHandler");

// Route imports
const healthRoutes = require("./routes/health.routes");
const authRoutes = require("./routes/authRoutes");
const roleRoutes = require("./routes/roleRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const reportRoutes = require("./routes/reportRoutes");
const leaveTypeRoutes = require("./routes/leaveType.routes");
const leaveRequestRoutes = require("./routes/leaveRequest.routes");
const attendanceRoutes = require("./routes/attendance.routes");
const workScheduleRoutes = require("./routes/workSchedule.routes");
const leaveReportRoutes = require("./routes/leaveReport.routes");
const authCheckRoutes = require("./routes/auth.routes"); // NEW
const performanceGoalRoutes = require("./routes/performanceGoal.routes"); // NEW
const performanceEvaluationRoutes = require("./routes/performanceEvaluation.routes"); // NEW
const performanceFeedbackRoutes = require("./routes/performanceFeedback.routes"); // NEW
const performanceHistoryRoutes = require("./routes/performanceHistory.routes"); // NEW

const app = express();

// Global middleware
app.use(express.json({ limit: "1mb" }));

app.use(cors({
    origin: process.env.CORS_ORIGIN || false,
    credentials: true
}));

app.use(cookieParser());

// Health routes
app.use("/", healthRoutes);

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

// Authentication
app.use("/api/auth", authRoutes);

// Administration, Dashboard and Reports
app.use("/api/v1", roleRoutes);
app.use("/api/v1", dashboardRoutes);
app.use("/api/v1", reportRoutes);

// Leave and Attendance Management
app.use("/api/v1/leave-types", leaveTypeRoutes);
app.use("/api/v1/leave", leaveRequestRoutes);
app.use("/api/v1/attendance", attendanceRoutes);
app.use("/api/v1/work-schedules", workScheduleRoutes);
app.use("/api/v1/leave-reports", leaveReportRoutes);

// Authentication check 
app.use("/api", authCheckRoutes); 

// Performance Management 
app.use("/api/v1/performance-goals", performanceGoalRoutes); // NEW
app.use("/api/v1/performance-evaluations", performanceEvaluationRoutes); // NEW
app.use("/api/v1/performance-feedbacks", performanceFeedbackRoutes); // NEW
app.use("/api/v1/performance-history", performanceHistoryRoutes); // NEW

// Handle undefined routes
app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
});

// Handle JSON parsing errors
app.use((error, req, res, next) => {
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({
            error: "Invalid JSON request body"
        });
    }

    if (error.type === "entity.too.large") {
        return res.status(413).json({
            error: "Request body is too large"
        });
    }

    next(error);
});

// Centralized error handler
app.use(errorHandler);

module.exports = app;

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

// Middleware
const errorHandler = require("./middleware/errorHandler");

// Route imports
const healthRoutes = require("./routes/health.routes");
const legacyAuthRoutes = require("./routes/auth.routes");
const employeeRoutes = require("./routes/employeeRoutes");
const employeeRecordRoutes = require("./routes/employeeRecordRoutes");
const organizationRoutes = require("./routes/organizationRoutes");
const authRoutes = require("./routes/authRoutes");
const roleRoutes = require("./routes/roleRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const reportRoutes = require("./routes/reportRoutes");
const leaveTypeRoutes = require("./routes/leaveType.routes");
const leaveRequestRoutes = require("./routes/leaveRequest.routes");
const attendanceRoutes = require("./routes/attendance.routes");
const recruitmentRoutes = require("./routes/recruitmentRoutes");
const interviewRoutes = require("./routes/interviewRoutes");
const performanceGoalRoutes = require("./routes/performanceGoal.routes");
const performanceEvaluationRoutes = require("./routes/performanceEvaluation.routes");
const performanceFeedbackRoutes = require("./routes/performanceFeedback.routes");
const performanceHistoryRoutes = require("./routes/performanceHistory.routes");
const performanceManagerRoutes = require("./routes/performanceManager.routes");
const performanceContextRoutes = require("./routes/performanceContext.routes");
const payrollRoutes = require("./routes/payroll.routes");
const authenticate = require("./middleware/authenticate");
const { resolvePerformancePrincipal } = require("./middleware/performanceAuthorization");

const app = express();

// Apply request parsing, CORS, and cookie support before route handlers run.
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
app.use("/api/roles", roleRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/leave-types", leaveTypeRoutes);
app.use("/api/leave-requests", leaveRequestRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/v1/recruitment", recruitmentRoutes);
app.use("/api/v1/interviews", interviewRoutes);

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

// Authentication routes establish and manage the shared signed-in session.
app.use("/api/auth", authRoutes);

// Administration, Dashboard and Reports
app.use("/api/v1", roleRoutes);
app.use("/api/v1", dashboardRoutes);
app.use("/api/v1", reportRoutes);
// Performance routes require a valid session and a server-resolved employee/role principal.
app.use("/api/v1/performance-goals", authenticate, resolvePerformancePrincipal, performanceGoalRoutes);
app.use("/api/v1/performance-evaluations", authenticate, resolvePerformancePrincipal, performanceEvaluationRoutes);
app.use("/api/v1/performance-feedbacks", authenticate, resolvePerformancePrincipal, performanceFeedbackRoutes);
app.use("/api/v1/performance-history", authenticate, resolvePerformancePrincipal, performanceHistoryRoutes);
app.use("/api/v1/performance-context", authenticate, resolvePerformancePrincipal, performanceContextRoutes);
app.use("/api/v1/performance-management", authenticate, resolvePerformancePrincipal, performanceManagerRoutes);
app.use("/api/v1/payroll", payrollRoutes);

// Leave and Attendance Management
app.use("/api/v1/leave-types", leaveTypeRoutes);
app.use("/api/v1/leave", leaveRequestRoutes);
app.use("/api/v1/attendance", attendanceRoutes);

// Keep terminal handlers last: unmatched paths become 404s and all propagated errors use one response contract.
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


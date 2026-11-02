const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const healthRoutes = require("./routes/health.routes");
const performanceGoalRoutes = require("./routes/performanceGoal.routes");
const performanceEvaluationRoutes = require("./routes/performanceEvaluation.routes");
const performanceFeedbackRoutes = require("./routes/performanceFeedback.routes");
const performanceHistoryRoutes = require("./routes/performanceHistory.routes");
const errorHandler = require("./middleware/errorHandler");

const app = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());
app.use("/", healthRoutes);
app.use("/api/v1/performance-goals", performanceGoalRoutes);
app.use("/api/v1/performance-evaluations", performanceEvaluationRoutes);
app.use("/api/v1/performance-feedbacks", performanceFeedbackRoutes);
app.use("/api/v1/performance-history", performanceHistoryRoutes);

app.use(errorHandler);

module.exports = app;
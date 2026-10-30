const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const healthRoutes = require("./routes/health.routes");

const salaryRoutes = require("./routes/salary.routes");
const payrollRoutes = require("./routes/payroll.routes");
const payslipRoutes = require("./routes/payslip.routes");
const errorHandler = require("./middleware/errorHandler");

const app = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());
app.use("/", healthRoutes);

// Routes
app.use("/api/v1/salaries", salaryRoutes);
app.use("/api/v1/payrolls", payrollRoutes);
app.use("/api/v1/payslips", payslipRoutes);

// Error handler (must always come after the routes)
app.use(errorHandler);

module.exports = app;
const express      = require("express");
const cors         = require("cors");
const cookieParser = require("cookie-parser");
const errorHandler = require("./middleware/errorHandler");

const app = express();

app.use(express.json());
app.use(cors());
app.use(cookieParser());

app.get("/", (req, res) => {
  res.json({ message: "HRMS API is running" });
});

// Routes
app.use("/api/v1/leave-types", require("./routes/leaveType.routes"));
app.use("/api/v1/leave",       require("./routes/leaveRequest.routes"));
app.use("/api/v1/attendance",  require("./routes/attendance.routes"));

// Error handler 
app.use(errorHandler);

module.exports = app;
const express = require("express");
const { assignEmployeeManager } = require("../controllers/performanceManager.controller");
const { requirePerformanceAuthentication, requirePerformancePermission } = require("../middleware/performanceAuthorization");

const router = express.Router();

router.patch(
  "/employees/:employeeId/manager",
  requirePerformanceAuthentication,
  requirePerformancePermission("performance:manager:assign"),
  assignEmployeeManager,
);

module.exports = router;

const express = require("express");
const {
  getEmployeeHistory,
  getEmployeeEvaluation,
  getMyEmployeeHistory,
} = require("../controllers/performanceHistory.controller");
const {
  requirePerformanceAuthentication,
  requirePerformancePermission,
} = require("../middleware/performanceAuthorization");

const router = express.Router();

// Historical data is available only to principals with the dedicated history-read permission.
router.use(requirePerformanceAuthentication);
router.get("/me", requirePerformancePermission("performance:history:read"), getMyEmployeeHistory);
router.get("/employee/:employeeId", requirePerformancePermission("performance:history:read"), getEmployeeHistory);
router.get("/employee/:employeeId/evaluations/:evaluationId", requirePerformancePermission("performance:history:read"), getEmployeeEvaluation);

module.exports = router;
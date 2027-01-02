const express = require("express");
const {
  createGoal,
  getGoals,
  getGoalById,
  updateGoal,
} = require("../controllers/performanceGoal.controller");
const { getEmployeeGoals } = require("../controllers/employeeGoal.controller");
const {
  updateGoalStatus,
  updateGoalProgress,
} = require("../controllers/goalTracking.controller");
const {
  requirePerformanceAuthentication,
  requirePerformancePermission,
} = require("../middleware/performanceAuthorization");

const router = express.Router();

// Authenticate the request once, then apply the least-privilege permission required by each operation.
router.use(requirePerformanceAuthentication);
router.post("/", requirePerformancePermission("performance:goals:write"), createGoal);
router.get("/", requirePerformancePermission("performance:goals:read"), getGoals);
router.get("/employee/:employeeId", requirePerformancePermission("performance:goals:read"), getEmployeeGoals);
router.get("/:id", requirePerformancePermission("performance:goals:read"), getGoalById);
router.patch("/:id", requirePerformancePermission("performance:goals:write"), updateGoal);
router.patch("/:id/status", requirePerformancePermission("performance:goals:write"), updateGoalStatus);
router.patch("/:id/progress", requirePerformancePermission("performance:goals:write"), updateGoalProgress);

module.exports = router;
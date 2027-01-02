const express = require("express");
const {
  createFeedback,
  getFeedbacks,
  getFeedbackById,
  updateFeedback,
  deleteFeedback,
} = require("../controllers/performanceFeedback.controller");
const {
  requirePerformanceAuthentication,
  requirePerformancePermission,
} = require("../middleware/performanceAuthorization");

const router = express.Router();

// Apply request authentication globally, then enforce separate read/write permissions on each endpoint.
router.use(requirePerformanceAuthentication);
router.post("/", requirePerformancePermission("performance:feedback:write"), createFeedback);
router.get("/", requirePerformancePermission("performance:feedback:read"), getFeedbacks);
router.get("/:id", requirePerformancePermission("performance:feedback:read"), getFeedbackById);
router.patch("/:id", requirePerformancePermission("performance:feedback:write"), updateFeedback);
router.delete("/:id", requirePerformancePermission("performance:feedback:write"), deleteFeedback);

module.exports = router;
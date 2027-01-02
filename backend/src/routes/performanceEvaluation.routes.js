const express = require("express");
const {
  createEvaluation,
  getEvaluations,
  getEvaluationById,
} = require("../controllers/performanceEvaluation.controller");
const { updateEvaluation } = require("../controllers/evaluationRating.controller");
const {
  submitEvaluation,
  deleteEvaluation,
} = require("../controllers/evaluationSubmit.controller");
const { getEvaluationFeedbacks } = require("../controllers/evaluationFeedback.controller");
const { getTeamEvaluations } = require("../controllers/teamEvaluation.controller");
const {
  requirePerformanceAuthentication,
  requirePerformancePermission,
} = require("../middleware/performanceAuthorization");

const router = express.Router();

// Apply request authentication globally, then enforce separate read/write permissions on each endpoint.
router.use(requirePerformanceAuthentication);
router.get("/team", requirePerformancePermission("performance:evaluations:team:read"), getTeamEvaluations);
router.post("/", requirePerformancePermission("performance:evaluations:write"), createEvaluation);
router.get("/", requirePerformancePermission("performance:evaluations:read"), getEvaluations);
router.get("/:id", requirePerformancePermission("performance:evaluations:read"), getEvaluationById);
router.get("/:id/feedbacks", requirePerformancePermission("performance:feedback:read"), getEvaluationFeedbacks);
router.patch("/:id", requirePerformancePermission("performance:evaluations:write"), updateEvaluation);
router.post("/:id/submit", requirePerformancePermission("performance:evaluations:write"), submitEvaluation);
router.delete("/:id", requirePerformancePermission("performance:evaluations:write"), deleteEvaluation);

module.exports = router;
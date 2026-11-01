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

const router = express.Router();

router.post("/", createEvaluation);
router.get("/", getEvaluations);
router.get("/:id", getEvaluationById);
router.get("/:id/feedbacks", getEvaluationFeedbacks);
router.patch("/:id", updateEvaluation);
router.post("/:id/submit", submitEvaluation);
router.delete("/:id", deleteEvaluation);

module.exports = router;
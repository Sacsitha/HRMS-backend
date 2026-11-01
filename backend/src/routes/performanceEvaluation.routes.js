const express = require("express");
const {
  createEvaluation,
  getEvaluations,
  getEvaluationById,
} = require("../controllers/performanceEvaluation.controller");
const { updateEvaluation } = require("../controllers/evaluationRating.controller");

const router = express.Router();

router.post("/", createEvaluation);
router.get("/", getEvaluations);
router.get("/:id", getEvaluationById);
router.patch("/:id", updateEvaluation);

module.exports = router;
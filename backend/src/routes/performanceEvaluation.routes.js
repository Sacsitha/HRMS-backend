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

const router = express.Router();

router.post("/", createEvaluation);
router.get("/", getEvaluations);
router.get("/:id", getEvaluationById);
router.patch("/:id", updateEvaluation);
router.post("/:id/submit", submitEvaluation);
router.delete("/:id", deleteEvaluation);

module.exports = router;
const express = require("express");
const {
  createEvaluation,
  getEvaluations,
  getEvaluationById,
} = require("../controllers/performanceEvaluation.controller");

const router = express.Router();

router.post("/", createEvaluation);
router.get("/", getEvaluations);
router.get("/:id", getEvaluationById);

module.exports = router;
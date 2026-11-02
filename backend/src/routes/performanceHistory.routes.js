const express = require("express");
const {
  getEmployeeHistory,
  getEmployeeEvaluation,
} = require("../controllers/performanceHistory.controller");

const router = express.Router();

router.get("/employee/:employeeId", getEmployeeHistory);
router.get("/employee/:employeeId/evaluations/:evaluationId", getEmployeeEvaluation);

module.exports = router;
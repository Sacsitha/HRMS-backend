const express = require("express");
const {
  createGoal,
  getGoals,
  getGoalById,
  updateGoal,
} = require("../controllers/performanceGoal.controller");
const { getEmployeeGoals } = require("../controllers/employeeGoal.controller");

const router = express.Router();

router.post("/", createGoal);
router.get("/", getGoals);
router.get("/employee/:employeeId", getEmployeeGoals);
router.get("/:id", getGoalById);
router.patch("/:id", updateGoal);

module.exports = router;
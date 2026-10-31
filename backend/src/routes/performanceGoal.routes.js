const express = require("express");
const {
  createGoal,
  getGoals,
  getGoalById,
  updateGoal,
} = require("../controllers/performanceGoal.controller");

const router = express.Router();

router.post("/", createGoal);
router.get("/", getGoals);
router.get("/:id", getGoalById);
router.patch("/:id", updateGoal);

module.exports = router;
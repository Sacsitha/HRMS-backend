const express = require("express");
const {
  createFeedback,
  getFeedbacks,
  getFeedbackById,
  updateFeedback,
  deleteFeedback,
} = require("../controllers/performanceFeedback.controller");

const router = express.Router();

router.post("/", createFeedback);
router.get("/", getFeedbacks);
router.get("/:id", getFeedbackById);
router.patch("/:id", updateFeedback);
router.delete("/:id", deleteFeedback);

module.exports = router;
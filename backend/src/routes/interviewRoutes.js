const express = require("express");
const interviewController = require("../controllers/interviewController");

const router = express.Router();

router.post("/", interviewController.scheduleInterview);
router.patch("/:interviewId", interviewController.updateInterview);
router.patch("/:interviewId/cancel", interviewController.cancelInterview);

module.exports = router;

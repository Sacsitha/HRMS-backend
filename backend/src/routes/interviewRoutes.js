const express = require("express");
const interviewController = require("../controllers/interviewController");
const { requireRecruitmentRole } = require("../middleware/recruitmentAuthorization");

const router = express.Router();

router.use(requireRecruitmentRole);
router.get("/", interviewController.getInterviews);
router.get("/:interviewId", interviewController.getInterviewById);
router.post("/", interviewController.scheduleInterview);
router.patch("/:interviewId", interviewController.updateInterview);
router.patch("/:interviewId/cancel", interviewController.cancelInterview);

module.exports = router;

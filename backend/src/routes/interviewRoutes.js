const express = require("express");
const interviewController = require("../controllers/interviewController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

const router = express.Router();

router.use(
    authenticate,
    authorizeRole("System Admin", "HR Manager", "HR Officer")
);

router.get("/", interviewController.listInterviews);
router.get("/options", interviewController.getInterviewOptions);
router.post("/", interviewController.scheduleInterview);
router.patch("/:interviewId", interviewController.updateInterview);
router.patch("/:interviewId/cancel", interviewController.cancelInterview);

module.exports = router;

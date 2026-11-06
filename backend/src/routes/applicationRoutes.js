const express = require("express");
const applicationController = require("../controllers/applicationController");
const { requireRecruitmentRole } = require("../middleware/recruitmentAuthorization");
const { createRateLimiter } = require("../middleware/recruitmentRateLimit");

const router = express.Router();
const applicationSubmissionRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 5
});

router.post("/", applicationSubmissionRateLimit, applicationController.submitApplication);
router.get("/", requireRecruitmentRole, applicationController.getApplications);
router.get("/:applicationId", requireRecruitmentRole, applicationController.getApplicationById);
router.patch("/:applicationId/status", requireRecruitmentRole, applicationController.updateApplicationStatus);

module.exports = router;

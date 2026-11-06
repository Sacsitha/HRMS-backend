const express = require("express");
const vacancyController = require("../controllers/vacancyController");
const { requireRecruitmentRole } = require("../middleware/recruitmentAuthorization");
const { createRateLimiter } = require("../middleware/recruitmentRateLimit");

const router = express.Router();
const publicVacancyRateLimit = createRateLimiter({ windowMs: 60 * 1000, max: 60 });

router.route("/")
    .get(publicVacancyRateLimit, vacancyController.getVacancies)
    .post(requireRecruitmentRole, vacancyController.createVacancy);

router.post("/:vacancyId/publish", requireRecruitmentRole, vacancyController.publishVacancy);
router.post("/:vacancyId/close", requireRecruitmentRole, vacancyController.closeVacancy);

router.route("/:vacancyId")
    .get(publicVacancyRateLimit, vacancyController.getVacancyById)
    .patch(requireRecruitmentRole, vacancyController.updateVacancy)
    .delete(requireRecruitmentRole, vacancyController.deleteVacancy);

module.exports = router;

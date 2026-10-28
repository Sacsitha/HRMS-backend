const express = require("express");
const vacancyController = require("../controllers/vacancyController");

const router = express.Router();

router.route("/")
    .get(vacancyController.getVacancies)
    .post(vacancyController.createVacancy);

router.post("/:vacancyId/publish", vacancyController.publishVacancy);
router.post("/:vacancyId/close", vacancyController.closeVacancy);

router.route("/:vacancyId")
    .get(vacancyController.getVacancyById)
    .patch(vacancyController.updateVacancy);

module.exports = router;

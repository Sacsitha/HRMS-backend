const express = require("express");
const {
    createApplication,
    createVacancy,
    deleteVacancy,
    getApplication,
    getVacancy,
    listApplications,
    listVacancies,
    updateApplicationStatus,
    updateVacancy
} = require("../controllers/recruitmentController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

const router = express.Router();

router.use(
    authenticate,
    authorizeRole("System Admin", "HR Manager", "HR Officer")
);

router.get("/vacancies", listVacancies);
router.post("/vacancies", createVacancy);
router.get("/vacancies/:vacancyId", getVacancy);
router.patch("/vacancies/:vacancyId", updateVacancy);
router.delete("/vacancies/:vacancyId", deleteVacancy);

router.get("/vacancies/:vacancyId/applications", listApplications);
router.post("/vacancies/:vacancyId/applications", createApplication);
router.get("/applications/:applicationId", getApplication);
router.patch("/applications/:applicationId/status", updateApplicationStatus);

module.exports = router;

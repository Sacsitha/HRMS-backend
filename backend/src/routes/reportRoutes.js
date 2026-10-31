const express = require("express");
const router = express.Router();

const {
    getEmployeeReport,
    getVacancyReport,
    getApplicationReport,
    getLeaveRequestReport
} = require("../controllers/reportController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

router.get(
    "/reports/employees",
    authenticate,
    authorizeRole("HR Manager", "System Admin"),
    getEmployeeReport
);

router.get(
    "/reports/vacancies",
    authenticate,
    authorizeRole("HR Manager", "System Admin", "Recruiter"),
    getVacancyReport
);

router.get(
    "/reports/applications",
    authenticate,
    authorizeRole("HR Manager", "System Admin", "Recruiter"),
    getApplicationReport
);

router.get(
    "/reports/leave-requests",
    authenticate,
    authorizeRole("HR Manager", "System Admin"),
    getLeaveRequestReport
);

module.exports = router;

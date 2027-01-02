const express = require("express");
const router = express.Router();

const { getDashboardSummary } = require("../controllers/dashboardController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

router.get(
    "/dashboard/summary",
    authenticate,
    authorizeRole(
        "System Admin",
        "HR Manager",
        "HR Officer",
        "CEO",
        "Recruiter",
        "Department Manager",
        "Employee"
    ),
    getDashboardSummary
);

module.exports = router;

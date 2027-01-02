const express = require("express");
const router = express.Router();

const { getDashboardSummary } = require("../controllers/dashboardController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

// The role gate controls entry; the controller further limits each summary to that role's data scope.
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

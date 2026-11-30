const express = require("express");
const router = express.Router();

const { getDashboardSummary } = require("../controllers/dashboardController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

router.get(
    "/dashboard/summary",
    authenticate,
    authorizeRole("HR Manager", "System Admin"),
    getDashboardSummary
);

module.exports = router;

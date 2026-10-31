const express = require("express");
const router = express.Router();

const { getEmployeeReport } = require("../controllers/reportController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

router.get(
    "/reports/employees",
    authenticate,
    authorizeRole("HR Manager", "System Admin"),
    getEmployeeReport
);

module.exports = router;

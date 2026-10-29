const express = require("express");
const {
    getOwnProfile,
    listEmployees,
    registerEmployee,
    updateEmployee,
    updateOwnProfile
} = require("../controllers/employeeController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

const router = express.Router();

router.post("/register", registerEmployee);
router.get("/me", authenticate, getOwnProfile);
router.patch("/me", authenticate, updateOwnProfile);
router.get("/", authenticate, authorizeRole("System Admin"), listEmployees);
router.patch("/:employeeId", authenticate, authorizeRole("System Admin"), updateEmployee);

module.exports = router;

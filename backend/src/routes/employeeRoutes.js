const express = require("express");
const {
    getOwnProfile,
    listEmployees,
    registerEmployee,
    updateEmployee,
    updateOwnProfile
} = require("../controllers/employeeController");
const authenticate = require("../middleware/authenticate");
const authorizePermission = require("../middleware/authorizePermission");

const router = express.Router();

// Registration is currently public; add authentication here if onboarding becomes invitation-only.
router.post("/register", registerEmployee);
router.get("/me", authenticate, getOwnProfile);
router.patch("/me", authenticate, updateOwnProfile);
// Directory and cross-employee updates require both an active session and the matching permission.
router.get("/", authenticate, authorizePermission("employees:read"), listEmployees);
router.patch("/:employeeId", authenticate, authorizePermission("employees:update"), updateEmployee);

module.exports = router;

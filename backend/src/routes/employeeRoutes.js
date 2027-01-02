const express = require("express");
const {
    getOwnProfile,
    listEmployees,
    registerEmployee,
    deleteEmployee,
    updateEmployee,
    updateOwnProfile
} = require("../controllers/employeeController");
const {
    createEmployee,
    getEmployeeProfile,
    updateEmployeeProfile
} = require("../controllers/employeeProfileController");
const authenticate = require("../middleware/authenticate");
const authorizePermission = require("../middleware/authorizePermission");
const authorizeEmployeeAccess = require("../middleware/authorizeEmployeeAccess");

const router = express.Router();

// Registration is currently public; add authentication here if onboarding becomes invitation-only.
router.post("/register", registerEmployee);
router.post("/", authenticate, authorizePermission("employees:create"), createEmployee);
router.get("/me", authenticate, getOwnProfile);
router.patch("/me", authenticate, updateOwnProfile);
// Directory and cross-employee updates require both an active session and the matching permission.
router.get("/", authenticate, authorizePermission("employees:read"), listEmployees);
router.get("/:employeeId/profile-details", authenticate, authorizeEmployeeAccess, getEmployeeProfile);
router.patch("/:employeeId/profile-details", authenticate, authorizePermission("employees:update"), authorizeEmployeeAccess, updateEmployeeProfile);
router.patch("/:employeeId", authenticate, authorizePermission("employees:update"), authorizeEmployeeAccess, updateEmployee);
router.delete("/:employeeId", authenticate, authorizePermission("employees:delete"), deleteEmployee);

module.exports = router;

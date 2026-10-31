const express = require("express");
const router = express.Router();

const {
    getAllRoles,
    assignUserRole,
    updateUserRole,
    getUserRoles,
    removeUserRole
} = require("../controllers/roleController");
const authenticate = require("../middleware/authenticate");
const authorizeRole = require("../middleware/authorizeRole");

const requireSystemAdmin = [
    authenticate,
    authorizeRole("System Admin")
];

// Get all available roles
router.get("/roles", authenticate, getAllRoles);

// Assign a role to a user
router.post("/users/:userId/roles", ...requireSystemAdmin, assignUserRole);

// Replace an assigned role with another role
router.put("/users/:userId/roles/:roleId", ...requireSystemAdmin, updateUserRole);

// Get roles assigned to a user
router.get("/users/:userId/roles", authenticate, getUserRoles);

// Remove a role from a user
router.delete("/users/:userId/roles/:roleId", ...requireSystemAdmin, removeUserRole);

module.exports = router;
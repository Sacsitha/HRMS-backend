const express = require("express");
const router = express.Router();

const {
    getAllRoles,
    getUsersWithRoles,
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

// Role catalogs are administrative data and are only exposed to System Admins.
router.get("/roles", ...requireSystemAdmin, getAllRoles);
router.get("/users/roles", ...requireSystemAdmin, getUsersWithRoles);

// Assign a role to a user
router.post("/users/:userId/roles", ...requireSystemAdmin, assignUserRole);

// Replace an assigned role with another role
router.put("/users/:userId/roles/:roleId", ...requireSystemAdmin, updateUserRole);

// Get roles assigned to a user
router.get("/users/:userId/roles", authenticate, getUserRoles);

// Remove a role from a user
router.delete("/users/:userId/roles/:roleId", ...requireSystemAdmin, removeUserRole);

module.exports = router;
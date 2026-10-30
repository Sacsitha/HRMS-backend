const express = require("express");
const router = express.Router();

const {
    getAllRoles,
    assignUserRole,
    updateUserRole,
    getUserRoles,
    removeUserRole
} = require("../controllers/roleController");
const { isSystemAdmin } = require("../middleware/roleMiddleware");

// Get all available roles
router.get("/roles", getAllRoles);

// Assign a role to a user
router.post("/users/:userId/roles", isSystemAdmin, assignUserRole);

// Replace an assigned role with another role
router.put("/users/:userId/roles/:roleId", isSystemAdmin, updateUserRole);

// Get roles assigned to a user
router.get("/users/:userId/roles", getUserRoles);

// Remove a role from a user
router.delete("/users/:userId/roles/:roleId", isSystemAdmin, removeUserRole);

module.exports = router;
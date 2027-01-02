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

// Role catalogs and assignment changes are limited to System Admins.
router.get("/roles", ...requireSystemAdmin, getAllRoles);
router.get("/users/roles", ...requireSystemAdmin, getUsersWithRoles);

// Assign, replace, and remove operations use the same administrator guard and audited controller flow.
router.post("/users/:userId/roles", ...requireSystemAdmin, assignUserRole);

router.put("/users/:userId/roles/:roleId", ...requireSystemAdmin, updateUserRole);

// A signed-in user may read their own assignments; the controller enforces self/admin scope.
router.get("/users/:userId/roles", authenticate, getUserRoles);

router.delete("/users/:userId/roles/:roleId", ...requireSystemAdmin, removeUserRole);

module.exports = router;
const express = require("express");
const {
    createDepartment,
    createPosition,
    deleteDepartment,
    deletePosition,
    listDepartments,
    listPositions,
    updateDepartment,
    updatePosition
} = require("../controllers/organizationController");
const authenticate = require("../middleware/authenticate");
const authorizePermission = require("../middleware/authorizePermission");

const router = express.Router();

// Each operation has its own permission so read access does not imply the ability to manage records.
router.get("/departments", authenticate, authorizePermission("departments:read"), listDepartments);
router.post("/departments", authenticate, authorizePermission("departments:manage"), createDepartment);
router.patch("/departments/:departmentId", authenticate, authorizePermission("departments:manage"), updateDepartment);
router.delete("/departments/:departmentId", authenticate, authorizePermission("departments:delete"), deleteDepartment);

router.get("/positions", authenticate, authorizePermission("positions:read"), listPositions);
router.post("/positions", authenticate, authorizePermission("positions:manage"), createPosition);
router.patch("/positions/:positionId", authenticate, authorizePermission("positions:manage"), updatePosition);
router.delete("/positions/:positionId", authenticate, authorizePermission("positions:delete"), deletePosition);

module.exports = router;

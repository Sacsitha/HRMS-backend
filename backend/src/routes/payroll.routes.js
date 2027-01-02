const express = require("express");
const authenticate = require("../middleware/authenticate");
const authorizePermission = require("../middleware/authorizePermission");
const {
  getPayroll,
  validatePayroll,
  approvePayroll,
  rejectPayroll,
} = require("../controllers/payroll.controller");
const {
  getMyPayslip,
  downloadMyPayslip,
} = require("../controllers/payrollSelfService.controller");

const router = express.Router();

router.get("/me", authenticate, authorizePermission("payroll:self:read"), getMyPayslip);
router.get("/me/pdf", authenticate, authorizePermission("payroll:self:read"), downloadMyPayslip);
router.get("/", authenticate, authorizePermission("payroll:view"), getPayroll);
router.post("/validate", authenticate, authorizePermission("payroll:validate"), validatePayroll);
router.post("/:id/approve", authenticate, authorizePermission("payroll:approve"), approvePayroll);
router.post("/:id/reject", authenticate, authorizePermission("payroll:reject"), rejectPayroll);

module.exports = router;

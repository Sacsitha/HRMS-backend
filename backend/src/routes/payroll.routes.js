const express = require("express");
const { authorizePayroll } = require("../middleware/payrollAuthorization");
const {
  createPayroll,
  getPayrolls,
  getPayrollHistory,
  getPayrollById,
  updatePayrollStatus,
  getPayrollAuditLogs,
} = require("../controllers/payroll.controller");

const router = express.Router();

router.post("/", authorizePayroll("payroll:calculate"), createPayroll);
router.get("/", authorizePayroll("payroll:read"), getPayrolls);
// "/history" must be declared before "/:id", otherwise "history" would be read as an id
router.get("/history", authorizePayroll("payroll:read"), getPayrollHistory);
router.get("/:id", authorizePayroll("payroll:read"), getPayrollById);
router.patch("/:id/status", authorizePayroll("payroll:finalize"), updatePayrollStatus);
router.get("/:id/audit-logs", authorizePayroll("payroll:read"), getPayrollAuditLogs);

module.exports = router;
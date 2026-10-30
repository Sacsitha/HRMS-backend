const express = require("express");
const {
  createPayroll,
  getPayrolls,
  getPayrollHistory,
  getPayrollById,
  updatePayrollStatus,
  getPayrollAuditLogs,
} = require("../controllers/payroll.controller");

const router = express.Router();

router.post("/", createPayroll);
router.get("/", getPayrolls);
// "/history" must be declared before "/:id", otherwise "history" would be read as an id
router.get("/history", getPayrollHistory);
router.get("/:id", getPayrollById);
router.patch("/:id/status", updatePayrollStatus);
router.get("/:id/audit-logs", getPayrollAuditLogs);

module.exports = router;
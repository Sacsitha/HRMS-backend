const express = require("express");
const { authorizePayroll } = require("../middleware/payrollAuthorization");
const {
  createPayslip,
  getPayslips,
  getPayslipById,
  downloadPayslip,
} = require("../controllers/payslip.controller");

const router = express.Router();

router.post("/", authorizePayroll("payslip:create"), createPayslip);
router.get("/", authorizePayroll("payslip:read"), getPayslips);
router.get("/:id", authorizePayroll("payslip:read"), getPayslipById);
router.get("/:id/download", authorizePayroll("payslip:read"), downloadPayslip);

module.exports = router;
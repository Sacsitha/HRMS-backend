const express = require("express");
const {
  createPayslip,
  getPayslips,
  getPayslipById,
  downloadPayslip,
} = require("../controllers/payslip.controller");

const router = express.Router();

router.post("/", createPayslip);
router.get("/", getPayslips);
router.get("/:id", getPayslipById);
router.get("/:id/download", downloadPayslip);

module.exports = router;
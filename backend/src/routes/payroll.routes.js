const express = require("express");
const {
  createPayroll,
  getPayrolls,
  getPayrollById,
} = require("../controllers/payroll.controller");

const router = express.Router();

router.post("/", createPayroll);
router.get("/", getPayrolls);
router.get("/:id", getPayrollById);

module.exports = router;
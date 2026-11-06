const express = require("express");
const { authorizePayroll } = require("../middleware/payrollAuthorization");
const {
  createSalary,
  getSalaries,
  getSalaryById,
  updateSalary,
  deleteSalary,
} = require("../controllers/salary.controller");

const router = express.Router();

router.post("/", authorizePayroll("salary:write"), createSalary);
router.get("/", authorizePayroll("salary:read"), getSalaries);
router.get("/:id", authorizePayroll("salary:read"), getSalaryById);
router.patch("/:id", authorizePayroll("salary:write"), updateSalary);
router.delete("/:id", authorizePayroll("salary:write"), deleteSalary);

module.exports = router;
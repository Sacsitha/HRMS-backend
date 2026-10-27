const express = require("express");
const {
  createSalary,
  getSalaries,
  getSalaryById,
  updateSalary,
  deleteSalary,
} = require("../controllers/salary.controller");

const router = express.Router();

router.post("/", createSalary);
router.get("/", getSalaries);
router.get("/:id", getSalaryById);
router.patch("/:id", updateSalary);
router.delete("/:id", deleteSalary);

module.exports = router;
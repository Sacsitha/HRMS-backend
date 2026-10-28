const express = require("express");
const { getOwnProfile, registerEmployee, updateOwnProfile } = require("../controllers/employeeController");
const authenticate = require("../middleware/authenticate");

const router = express.Router();

router.post("/register", registerEmployee);
router.get("/me", authenticate, getOwnProfile);
router.patch("/me", authenticate, updateOwnProfile);

module.exports = router;

const express = require("express");
const { getOwnProfile, registerEmployee } = require("../controllers/employeeController");
const authenticate = require("../middleware/authenticate");

const router = express.Router();

router.post("/register", registerEmployee);
router.get("/me", authenticate, getOwnProfile);

module.exports = router;

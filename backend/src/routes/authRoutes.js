const express = require("express");
const { login, logout, verifyOtp } = require("../controllers/authController");
const authenticate = require("../middleware/authenticate");

const router = express.Router();

router.post("/login", login);
router.post("/verify-otp", verifyOtp);
router.post("/logout", authenticate, logout);

module.exports = router;

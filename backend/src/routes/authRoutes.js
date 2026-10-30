const express = require("express");
const { login, logout, verifyOtp } = require("../controllers/authController");
const authenticate = require("../middleware/authenticate");
const { createRateLimiter } = require("../middleware/rateLimit");

const router = express.Router();
// Keep separate buckets so requests to one credential step do not consume the other's allowance.
const loginRateLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const otpRateLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });

router.post("/login", loginRateLimit, login);
router.post("/verify-otp", otpRateLimit, verifyOtp);
router.post("/logout", authenticate, logout);

module.exports = router;

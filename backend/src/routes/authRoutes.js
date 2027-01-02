const express = require("express");
const {
    changePassword,
    getAuthenticatedUser,
    login,
    logout,
    requestPasswordReset,
    resetPassword,
    verifyOtp
} = require("../controllers/authController");
const authenticate = require("../middleware/authenticate");
const { createRateLimiter } = require("../middleware/rateLimit");

const router = express.Router();
// Keep separate buckets so requests to one credential step do not consume the other's allowance.
const loginRateLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const otpRateLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const passwordResetRequestRateLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const passwordResetRateLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });

router.post("/login", loginRateLimit, login);
router.post("/verify-otp", otpRateLimit, verifyOtp);
router.get("/me", authenticate, getAuthenticatedUser);
router.post("/logout", authenticate, logout);
router.post("/change-password", authenticate, changePassword);
router.post("/password-reset/request", passwordResetRequestRateLimit, requestPasswordReset);
router.post("/password-reset/confirm", passwordResetRateLimit, resetPassword);

module.exports = router;

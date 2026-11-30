const express = require("express");
const { getAuthStatus } = require("../controllers/auth.controller");
const { requireAuth } = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/auth-check", requireAuth, getAuthStatus);

module.exports = router;

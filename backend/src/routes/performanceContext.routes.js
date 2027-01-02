const express = require("express");
const { getPerformanceContext } = require("../controllers/performanceContext.controller");
const { requirePerformanceAuthentication } = require("../middleware/performanceAuthorization");

const router = express.Router();

router.get("/", requirePerformanceAuthentication, getPerformanceContext);

module.exports = router;

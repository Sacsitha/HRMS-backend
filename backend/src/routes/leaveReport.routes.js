const express = require('express');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');
const ROLES = require('../config/roles');
const leaveReportController = require('../controllers/leaveReport.controller');

const router = express.Router();

// Real login + the seeded "HR Manager" role
router.use(authenticate, authorizeRole(ROLES.HR_MANAGER));
router.get('/summary', leaveReportController.getLeaveSummary);

module.exports = router;
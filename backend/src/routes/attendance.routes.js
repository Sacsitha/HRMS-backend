const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');
const attachLeaveAttendancePrincipal = require('../middleware/leaveAttendancePrincipal');
const ROLES = require('../config/roles');
const attendanceController = require('../controllers/attendance.controller');

// HR Manager summary report (does not require an Employee profile or Department Manager role).
router.get('/summary', authenticate, authorizeRole(ROLES.HR_MANAGER), attendanceController.getAttendanceSummary);

router.use(authenticate, attachLeaveAttendancePrincipal);
router.post('/checkin', attendanceController.checkIn);
router.put('/checkout', attendanceController.checkOut);
router.get('/my', attendanceController.getMyAttendance);
router.get('/employee/:id', attendanceController.getEmployeeAttendance);
router.get('/report', attendanceController.getAttendanceReport);

module.exports = router;
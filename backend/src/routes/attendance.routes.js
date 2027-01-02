const express    = require('express');
const router     = express.Router();
const authenticationUnavailable = require('../middleware/authenticationUnavailable');
const attendanceController = require('../controllers/attendance.controller');

// Keep every attendance endpoint closed until trusted authentication and manager scope are integrated.
router.use(authenticationUnavailable);

router.post('/checkin',          attendanceController.checkIn);
router.put('/checkout',           attendanceController.checkOut);
router.get('/my',                attendanceController.getMyAttendance);
router.get('/employee/:id',      attendanceController.getEmployeeAttendance);
router.get('/report',            attendanceController.getAttendanceReport);

module.exports = router;
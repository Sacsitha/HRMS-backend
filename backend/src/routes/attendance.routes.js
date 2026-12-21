const express    = require('express');
const router     = express.Router();
const authenticate = require('../middleware/authenticate');
const attachLeaveAttendancePrincipal = require('../middleware/leaveAttendancePrincipal');
const attendanceController = require('../controllers/attendance.controller');

router.use(authenticate, attachLeaveAttendancePrincipal);
router.post('/checkin',          attendanceController.checkIn);
router.put('/checkout',           attendanceController.checkOut);
router.get('/my',                attendanceController.getMyAttendance);
router.get('/employee/:id',      attendanceController.getEmployeeAttendance);
router.get('/report',            attendanceController.getAttendanceReport);

module.exports = router;
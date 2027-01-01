const express    = require('express');
const router     = express.Router();
const authenticationUnavailable = require('../middleware/authenticationUnavailable');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');
const attendanceController = require('../controllers/attendance.controller');

router.get(
  '/report',
  authenticate,
  authorizeRole('HR Manager', 'System Admin'),
  authenticationUnavailable
);

router.use(authenticationUnavailable);

router.post('/checkin',          attendanceController.checkIn);
router.put('/checkout',           attendanceController.checkOut);
router.get('/my',                attendanceController.getMyAttendance);
router.get('/employee/:id',      attendanceController.getEmployeeAttendance);
router.get('/report',            attendanceController.getAttendanceReport);

module.exports = router;
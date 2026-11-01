const express    = require('express');
const router     = express.Router();
const { tempAuth, requireManager } = require('../middleware/tempAuth');
const attendanceController = require('../controllers/attendance.controller');

router.use(tempAuth);

router.post('/checkin',          requireManager, attendanceController.checkIn);
router.put('/checkout',          requireManager, attendanceController.checkOut);
router.get('/my',                attendanceController.getMyAttendance);
router.get('/employee/:id',      requireManager, attendanceController.getEmployeeAttendance);
router.get('/report',            requireManager, attendanceController.getAttendanceReport);

module.exports = router;
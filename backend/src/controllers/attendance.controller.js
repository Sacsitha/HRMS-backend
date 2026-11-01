const attendanceService = require('../services/attendance.service');

const checkIn = async (req, res, next) => {
  try {
    const { employeeId } = req.body;
    if (!employeeId) return res.status(400).json({ success: false, message: 'employeeId is required', error: { code: 'MISSING_EMPLOYEE_ID' } });
    const record = await attendanceService.checkIn(parseInt(employeeId));
    res.status(201).json({ success: true, message: 'Checked in successfully', data: record });
  } catch (err) { next(err); }
};

const checkOut = async (req, res, next) => {
  try {
    const { employeeId } = req.body;
    if (!employeeId) return res.status(400).json({ success: false, message: 'employeeId is required', error: { code: 'MISSING_EMPLOYEE_ID' } });
    const record = await attendanceService.checkOut(parseInt(employeeId));
    res.status(200).json({ success: true, message: 'Checked out successfully', data: record });
  } catch (err) { next(err); }
};

const getMyAttendance = async (req, res, next) => {
  try {
    const month = parseInt(req.query.month) || new Date().getMonth() + 1;
    const year  = parseInt(req.query.year)  || new Date().getFullYear();
    const records = await attendanceService.getMyAttendance(req.user.id, month, year);
    res.status(200).json({ success: true, message: 'Attendance retrieved', data: records });
  } catch (err) { next(err); }
};

const getEmployeeAttendance = async (req, res, next) => {
  try {
    const month = parseInt(req.query.month) || new Date().getMonth() + 1;
    const year  = parseInt(req.query.year)  || new Date().getFullYear();
    const records = await attendanceService.getEmployeeAttendance(parseInt(req.params.id), month, year);
    res.status(200).json({ success: true, message: 'Employee attendance retrieved', data: records });
  } catch (err) { next(err); }
};

const getAttendanceReport = async (req, res, next) => {
  try {
    const month = parseInt(req.query.month) || new Date().getMonth() + 1;
    const year  = parseInt(req.query.year)  || new Date().getFullYear();
    const records = await attendanceService.getAttendanceReport(month, year);
    res.status(200).json({ success: true, message: 'Attendance report retrieved', data: records });
  } catch (err) { next(err); }
};

module.exports = { checkIn, checkOut, getMyAttendance, getEmployeeAttendance, getAttendanceReport };
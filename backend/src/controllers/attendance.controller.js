const attendanceService = require('../services/attendance.service');
const {
  assertCanManageEmployee,
  getEmployeePrincipal,
  getManagerPrincipal
} = require('../utils/leaveAttendancePrincipal');
const {
  parseMonthAndYear,
  parsePositiveInteger
} = require('../utils/leaveAttendanceValidation');

// Identity and manager scope are resolved from the trusted principal before service calls.
const checkIn = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const employeeId = req.body && req.body.employeeId;
    const id = parsePositiveInteger(employeeId, 'employeeId');
    assertCanManageEmployee(principal, id);
    const record = await attendanceService.checkIn(id);
    res.status(201).json({ success: true, message: 'Checked in successfully', data: record });
  } catch (err) { next(err); }
};

const checkOut = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const employeeId = req.body && req.body.employeeId;
    const id = parsePositiveInteger(employeeId, 'employeeId');
    assertCanManageEmployee(principal, id);
    const record = await attendanceService.checkOut(id);
    res.status(200).json({ success: true, message: 'Checked out successfully', data: record });
  } catch (err) { next(err); }
};

const getMyAttendance = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const { month, year } = parseMonthAndYear(req.query);
    const records = await attendanceService.getMyAttendance(principal.employeeId, month, year);
    res.status(200).json({ success: true, message: 'Attendance retrieved', data: records });
  } catch (err) { next(err); }
};

const getEmployeeAttendance = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const employeeId = parsePositiveInteger(req.params.id, 'id');
    assertCanManageEmployee(principal, employeeId);
    const { month, year } = parseMonthAndYear(req.query);
    const records = await attendanceService.getEmployeeAttendance(employeeId, month, year);
    res.status(200).json({ success: true, message: 'Employee attendance retrieved', data: records });
  } catch (err) { next(err); }
};

const getAttendanceReport = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const { month, year } = parseMonthAndYear(req.query);
    const records = await attendanceService.getAttendanceReport(
      month,
      year,
      principal.managedEmployeeIds
    );
    res.status(200).json({ success: true, message: 'Attendance report retrieved', data: records });
  } catch (err) { next(err); }
};

module.exports = { checkIn, checkOut, getMyAttendance, getEmployeeAttendance, getAttendanceReport };
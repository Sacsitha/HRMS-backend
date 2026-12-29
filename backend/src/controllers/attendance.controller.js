const attendanceService = require('../services/attendance.service');
const {
  assertCanManageEmployee,
  getEmployeePrincipal,
  getManagerPrincipal
} = require('../utils/leaveAttendancePrincipal');
const {
  parseAttendanceDateFilter,
  parsePositiveInteger
} = require('../utils/leaveAttendanceValidation');

// Department Manager records check-in for an employee in their verified scope.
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

// Department Manager records check-out; hours worked are computed server-side.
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

// Any logged-in employee can view only their own attendance history (month/year or from/to).
const getMyAttendance = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const filter = parseAttendanceDateFilter(req.query);
    const range = filter.from !== undefined || filter.to !== undefined ? filter : undefined;
    const records = await attendanceService.getMyAttendance(
      principal.employeeId,
      filter.month,
      filter.year,
      range
    );
    res.status(200).json({ success: true, message: 'Attendance retrieved', data: records });
  } catch (err) { next(err); }
};

// Manager view is restricted to employees in the manager's verified scope (month/year or from/to).
const getEmployeeAttendance = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const employeeId = parsePositiveInteger(req.params.id, 'id');
    assertCanManageEmployee(principal, employeeId);
    const filter = parseAttendanceDateFilter(req.query);
    const range = filter.from !== undefined || filter.to !== undefined ? filter : undefined;
    const records = await attendanceService.getEmployeeAttendance(
      employeeId,
      filter.month,
      filter.year,
      range
    );
    res.status(200).json({ success: true, message: 'Employee attendance retrieved', data: records });
  } catch (err) { next(err); }
};

// Monthly or date-range team report scoped strictly to managedEmployeeIds.
const getAttendanceReport = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const filter = parseAttendanceDateFilter(req.query);
    const range = filter.from !== undefined || filter.to !== undefined ? filter : undefined;
    const records = await attendanceService.getAttendanceReport(
      filter.month,
      filter.year,
      principal.managedEmployeeIds,
      range
    );
    res.status(200).json({ success: true, message: 'Attendance report retrieved', data: records });
  } catch (err) { next(err); }
};

// Org-wide attendance summary report for HR Manager (auth & role enforced at router).
const getAttendanceSummary = async (req, res, next) => {
  try {
    const filter = parseAttendanceDateFilter(req.query);
    const summary = await attendanceService.getAttendanceSummary(filter);
    res.status(200).json({ success: true, message: 'Attendance summary retrieved', data: summary });
  } catch (err) { next(err); }
};

module.exports = {
  checkIn,
  checkOut,
  getMyAttendance,
  getEmployeeAttendance,
  getAttendanceReport,
  getAttendanceSummary
};
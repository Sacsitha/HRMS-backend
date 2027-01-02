const leaveRequestService = require('../services/leaveRequest.service');
const {
  getEmployeePrincipal,
  getManagerPrincipal
} = require('../utils/leaveAttendancePrincipal');

const { parsePositiveInteger } = require('../utils/leaveAttendanceValidation');

// Submit a leave request on behalf of the authenticated employee only.
const applyLeave = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const leave = await leaveRequestService.applyLeave(principal.employeeId, req.body);
    res.status(201).json({ success: true, message: 'Leave request submitted', data: leave });
  } catch (err) { next(err); }
};

// Return leave history belonging to the authenticated employee.
const getMyLeaves = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const leaves = await leaveRequestService.getMyLeaves(principal.employeeId);
    res.status(200).json({ success: true, message: 'Leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

// Compute remaining balance dynamically from approved leave dates (supports optional ?year=YYYY).
const getLeaveBalance = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const year = req.query && req.query.year !== undefined
      ? parsePositiveInteger(req.query.year, 'year')
      : undefined;
    const balance = await leaveRequestService.getLeaveBalance(principal.employeeId, year);
    res.status(200).json({ success: true, message: 'Leave balance retrieved', data: balance });
  } catch (err) { next(err); }
};

// Only the owner of a PENDING leave request can cancel it (soft-cancelled to preserve history).
const cancelLeave = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const leaveRequestId = parsePositiveInteger(req.params.id, 'id');
    const cancelled = await leaveRequestService.cancelLeave(principal.employeeId, leaveRequestId);
    res.status(200).json({ success: true, message: 'Leave request cancelled', data: cancelled });
  } catch (err) { next(err); }
};

// Manager queue filtered to employees in managedEmployeeIds.
const getPendingLeaves = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const leaves = await leaveRequestService.getPendingLeaves(principal.managedEmployeeIds);
    res.status(200).json({ success: true, message: 'Pending leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

// Full leave history for employees in managedEmployeeIds.
const getAllLeaves = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const leaves = await leaveRequestService.getAllLeaves(principal.managedEmployeeIds);
    res.status(200).json({ success: true, message: 'All leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

// Approve a PENDING request inside the manager's verified scope.
const approveLeave = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const leaveRequestId = parsePositiveInteger(req.params.id, 'id');
    const leave = await leaveRequestService.approveLeave(
      leaveRequestId,
      principal.employeeId,
      principal.managedEmployeeIds
    );
    res.status(200).json({ success: true, message: 'Leave request approved', data: leave });
  } catch (err) { next(err); }
};

// Reject a PENDING request inside the manager's verified scope.
const rejectLeave = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const leaveRequestId = parsePositiveInteger(req.params.id, 'id');
    const leave = await leaveRequestService.rejectLeave(
      leaveRequestId,
      principal.employeeId,
      principal.managedEmployeeIds
    );
    res.status(200).json({ success: true, message: 'Leave request rejected', data: leave });
  } catch (err) { next(err); }
};

module.exports = {
  applyLeave,
  getMyLeaves,
  getLeaveBalance,
  cancelLeave,
  getPendingLeaves,
  getAllLeaves,
  approveLeave,
  rejectLeave
};
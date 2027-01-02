const leaveRequestService = require('../services/leaveRequest.service');
const {
  getEmployeePrincipal,
  getManagerPrincipal
} = require('../utils/leaveAttendancePrincipal');
const {
  parsePositiveInteger
} = require('../utils/leaveAttendanceValidation');

// Employee and manager principals determine the data scope; request bodies never supply the actor identity.
const applyLeave = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const leave = await leaveRequestService.applyLeave(principal.employeeId, req.body);
    res.status(201).json({ success: true, message: 'Leave request submitted', data: leave });
  } catch (err) { next(err); }
};

const getMyLeaves = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const leaves = await leaveRequestService.getMyLeaves(principal.employeeId);
    res.status(200).json({ success: true, message: 'Leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

const getLeaveBalance = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const balance = await leaveRequestService.getLeaveBalance(principal.employeeId);
    res.status(200).json({ success: true, message: 'Leave balance retrieved', data: balance });
  } catch (err) { next(err); }
};

const cancelLeave = async (req, res, next) => {
  try {
    const principal = getEmployeePrincipal(req);
    const leaveRequestId = parsePositiveInteger(req.params.id, 'id');
    await leaveRequestService.cancelLeave(principal.employeeId, leaveRequestId);
    res.status(200).json({ success: true, message: 'Leave request cancelled', data: null });
  } catch (err) { next(err); }
};

const getPendingLeaves = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const leaves = await leaveRequestService.getPendingLeaves(principal.managedEmployeeIds);
    res.status(200).json({ success: true, message: 'Pending leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

const getAllLeaves = async (req, res, next) => {
  try {
    const principal = getManagerPrincipal(req);
    const leaves = await leaveRequestService.getAllLeaves(principal.managedEmployeeIds);
    res.status(200).json({ success: true, message: 'All leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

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
  applyLeave, getMyLeaves, getLeaveBalance, cancelLeave,
  getPendingLeaves, getAllLeaves, approveLeave, rejectLeave
};
const leaveRequestService = require('../services/leaveRequest.service');

const applyLeave = async (req, res, next) => {
  try {
    const leave = await leaveRequestService.applyLeave(req.user.id, req.body);
    res.status(201).json({ success: true, message: 'Leave request submitted', data: leave });
  } catch (err) { next(err); }
};

const getMyLeaves = async (req, res, next) => {
  try {
    const leaves = await leaveRequestService.getMyLeaves(req.user.id);
    res.status(200).json({ success: true, message: 'Leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

const getLeaveBalance = async (req, res, next) => {
  try {
    const balance = await leaveRequestService.getLeaveBalance(req.user.id);
    res.status(200).json({ success: true, message: 'Leave balance retrieved', data: balance });
  } catch (err) { next(err); }
};

const cancelLeave = async (req, res, next) => {
  try {
    await leaveRequestService.cancelLeave(req.user.id, parseInt(req.params.id));
    res.status(200).json({ success: true, message: 'Leave request cancelled', data: null });
  } catch (err) { next(err); }
};

const getPendingLeaves = async (req, res, next) => {
  try {
    const leaves = await leaveRequestService.getPendingLeaves();
    res.status(200).json({ success: true, message: 'Pending leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

const getAllLeaves = async (req, res, next) => {
  try {
    const leaves = await leaveRequestService.getAllLeaves();
    res.status(200).json({ success: true, message: 'All leave requests retrieved', data: leaves });
  } catch (err) { next(err); }
};

const approveLeave = async (req, res, next) => {
  try {
    const leave = await leaveRequestService.approveLeave(parseInt(req.params.id), req.user.id);
    res.status(200).json({ success: true, message: 'Leave request approved', data: leave });
  } catch (err) { next(err); }
};

const rejectLeave = async (req, res, next) => {
  try {
    const leave = await leaveRequestService.rejectLeave(parseInt(req.params.id), req.user.id);
    res.status(200).json({ success: true, message: 'Leave request rejected', data: leave });
  } catch (err) { next(err); }
};

module.exports = {
  applyLeave, getMyLeaves, getLeaveBalance, cancelLeave,
  getPendingLeaves, getAllLeaves, approveLeave, rejectLeave
};
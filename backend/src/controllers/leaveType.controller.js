const leaveTypeService = require('../services/leaveType.service');
const { parsePositiveInteger } = require('../utils/leaveAttendanceValidation');

// Read routes require authentication (enforced at the router).
const getAllLeaveTypes = async (req, res, next) => {
  try {
    const leaveTypes = await leaveTypeService.getAllLeaveTypes();
    res.status(200).json({
      success: true,
      message: 'Leave types retrieved successfully',
      data: leaveTypes
    });
  } catch (err) {
    next(err);
  }
};

const getLeaveTypeById = async (req, res, next) => {
  try {
    const leaveTypeId = parsePositiveInteger(req.params.id, 'id');
    const leaveType = await leaveTypeService.getLeaveTypeById(leaveTypeId);
    if (!leaveType) {
      return res.status(404).json({
        success: false,
        message: 'Leave type not found',
        error: { code: 'NOT_FOUND' }
      });
    }
    res.status(200).json({
      success: true,
      message: 'Leave type retrieved successfully',
      data: leaveType
    });
  } catch (err) {
    next(err);
  }
};

// Mutation routes require HR Officer, HR Manager, or System Admin (enforced at the router).
// Passes req.auth.userId so every change is atomically written to leave_type_audits.
const createLeaveType = async (req, res, next) => {
  try {
    const leaveType = await leaveTypeService.createLeaveType(req.body, req.auth.userId);
    res.status(201).json({
      success: true,
      message: 'Leave type created successfully',
      data: leaveType
    });
  } catch (err) {
    next(err);
  }
};

const updateLeaveType = async (req, res, next) => {
  try {
    const leaveTypeId = parsePositiveInteger(req.params.id, 'id');
    const leaveType = await leaveTypeService.updateLeaveType(
      leaveTypeId,
      req.body,
      req.auth.userId
    );
    res.status(200).json({
      success: true,
      message: 'Leave type updated successfully',
      data: leaveType
    });
  } catch (err) {
    next(err);
  }
};

// Soft-deactivates the leave type so historical leave requests remain intact.
const deleteLeaveType = async (req, res, next) => {
  try {
    const leaveTypeId = parsePositiveInteger(req.params.id, 'id');
    await leaveTypeService.deleteLeaveType(leaveTypeId, req.auth.userId);
    res.status(200).json({
      success: true,
      message: 'Leave type deactivated successfully',
      data: null
    });
  } catch (err) {
    next(err);
  }
};

// Returns audit trail entries for a leave type (newest first).
const getLeaveTypeAudits = async (req, res, next) => {
  try {
    const leaveTypeId = parsePositiveInteger(req.params.id, 'id');
    const audits = await leaveTypeService.getLeaveTypeAudits(leaveTypeId);
    res.status(200).json({
      success: true,
      message: 'Leave type audit history retrieved successfully',
      data: audits
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAllLeaveTypes,
  getLeaveTypeById,
  getLeaveTypeAudits,
  createLeaveType,
  updateLeaveType,
  deleteLeaveType
};
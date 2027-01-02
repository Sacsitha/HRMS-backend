const leaveTypeService = require('../services/leaveType.service');
const { getEmployeePrincipal, getManagerPrincipal } = require('../utils/leaveAttendancePrincipal');
const { parsePositiveInteger } = require('../utils/leaveAttendanceValidation');

// Read operations require an authenticated employee principal; writes additionally require manager scope.
const getAllLeaveTypes = async (req, res, next) => {
  try {
    getEmployeePrincipal(req);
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
    getEmployeePrincipal(req);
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

const createLeaveType = async (req, res, next) => {
  try {
    getManagerPrincipal(req);
    const leaveType = await leaveTypeService.createLeaveType(req.body);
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
    getManagerPrincipal(req);
    const leaveTypeId = parsePositiveInteger(req.params.id, 'id');
    const leaveType = await leaveTypeService.updateLeaveType(leaveTypeId, req.body);
    res.status(200).json({
      success: true,
      message: 'Leave type updated successfully',
      data: leaveType
    });
  } catch (err) {
    next(err);
  }
};

const deleteLeaveType = async (req, res, next) => {
  try {
    getManagerPrincipal(req);
    const leaveTypeId = parsePositiveInteger(req.params.id, 'id');
    await leaveTypeService.deleteLeaveType(leaveTypeId);
    res.status(200).json({
      success: true,
      message: 'Leave type deactivated successfully',
      data: null
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getAllLeaveTypes,
  getLeaveTypeById,
  createLeaveType,
  updateLeaveType,
  deleteLeaveType
};
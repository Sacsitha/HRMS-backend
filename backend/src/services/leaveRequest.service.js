const models = require("../models");
const { createError } = require('../utils/leaveAttendanceErrors');
const {
  calculateInclusiveDays,
  parseIsoDate,
  parsePositiveInteger
} = require('../utils/leaveAttendanceValidation');

// Validate employee identifiers and manager scope before issuing leave persistence operations.
const requireEmployee = async (employeeId) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  const employee = await models.employee.findByEmployeeId(id);
  if (!employee) {
    throw createError('Employee not found', 404, 'NOT_FOUND');
  }
  return id;
};

const normalizeManagedEmployeeIds = (ids) => {
  if (!Array.isArray(ids)) {
    throw createError('Verified manager scope is not configured', 503, 'AUTHORIZATION_NOT_CONFIGURED');
  }
  return [...new Set(ids.map((id) => parsePositiveInteger(id, 'managedEmployeeId')))];
};

const requireManagedEmployee = (employeeIds, employeeId) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  if (!employeeIds.includes(id)) {
    throw createError('You are not authorized to manage this employee', 403, 'FORBIDDEN');
  }
};

const getStoredDuration = (request) => {
  try {
    return calculateInclusiveDays(request.startDate, request.endDate);
  } catch {
    throw createError('Stored leave request has an invalid date range', 500, 'INVALID_LEAVE_RECORD');
  }
};

const applyLeave = async (employeeId, data) => {
  const id = await requireEmployee(employeeId);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Request body must be an object', 400, 'INVALID_INPUT');
  }

  const leaveTypeId = parsePositiveInteger(data.leaveTypeId, 'leaveTypeId');
  const startDate = parseIsoDate(data.startDate, 'startDate');
  const endDate = parseIsoDate(data.endDate, 'endDate');
  const totalDays = calculateInclusiveDays(startDate, endDate);
  const reason = typeof data.reason === 'string' ? data.reason.trim() : '';

  if (!reason || reason.length > 2000) {
    throw createError('reason must be a non-empty string of at most 2000 characters', 400, 'INVALID_INPUT');
  }

  try {
    // Serializable isolation protects the overlap-check-and-create sequence from concurrent requests.
    return await models.withTransaction(async (transaction) => {
      const leaveType = await transaction.leaveType.findById(leaveTypeId);
      if (!leaveType || !leaveType.isActive) {
        throw createError('Active leave type not found', 404, 'NOT_FOUND');
      }

      const overlap = await transaction.leaveRequest.findOverlapping(id, startDate, endDate);
      if (overlap) {
        throw createError('Leave dates overlap with an existing request', 409, 'LEAVE_DATE_CONFLICT');
      }

      return transaction.leaveRequest.createPending({
          employeeId: id,
          leaveTypeId,
          startDate,
          endDate,
          totalDays,
          reason
      });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error.code === 'P2034') {
      throw createError('Leave request conflicts with another concurrent change', 409, 'LEAVE_DATE_CONFLICT');
    }
    throw error;
  }
};

const getMyLeaves = async (employeeId) => {
  const id = await requireEmployee(employeeId);
  return models.leaveRequest.listForEmployee(id);
};

const getLeaveBalance = async (employeeId) => {
  const id = await requireEmployee(employeeId);
  const leaveTypes = await models.leaveType.listActive();
  const approved = await models.leaveRequest.listApprovedForEmployee(id);

  return leaveTypes.map((leaveType) => {
    // Recompute from persisted dates so a corrupt stored totalDays value cannot inflate the balance.
    const used = approved
      .filter((request) => request.leaveTypeId === leaveType.leaveTypeId)
      .reduce((sum, request) => sum + getStoredDuration(request), 0);

    return {
      leaveType: leaveType.name,
      maxDays: leaveType.maxDays,
      used,
      remaining: leaveType.maxDays - used
    };
  });
};

const cancelLeave = async (employeeId, leaveRequestId) => {
  const id = await requireEmployee(employeeId);
  const requestId = parsePositiveInteger(leaveRequestId, 'leaveRequestId');
  const request = await models.leaveRequest.findById(requestId);

  if (!request) throw createError('Leave request not found', 404, 'NOT_FOUND');
  if (request.employeeId !== id) throw createError('Unauthorized', 403, 'FORBIDDEN');
  if (request.status !== 'PENDING') {
    throw createError('Only pending requests can be cancelled', 409, 'INVALID_LEAVE_STATE');
  }

  const result = await models.leaveRequest.cancelPending(requestId, id);
  if (result.count !== 1) {
    throw createError('Leave request is no longer pending', 409, 'INVALID_LEAVE_STATE');
  }
};

const getPendingLeaves = async (managedEmployeeIds) => {
  const employeeIds = normalizeManagedEmployeeIds(managedEmployeeIds);
  return models.leaveRequest.listForManagedEmployees(employeeIds, 'PENDING', 'asc');
};

const getAllLeaves = async (managedEmployeeIds) => {
  const employeeIds = normalizeManagedEmployeeIds(managedEmployeeIds);
  return models.leaveRequest.listForManagedEmployees(employeeIds, undefined, 'desc');
};

const reviewLeave = async (leaveRequestId, reviewerEmployeeId, managedEmployeeIds, status) => {
  const requestId = parsePositiveInteger(leaveRequestId, 'leaveRequestId');
  const reviewerId = parsePositiveInteger(reviewerEmployeeId, 'reviewerEmployeeId');
  const employeeIds = normalizeManagedEmployeeIds(managedEmployeeIds);
  const request = await models.leaveRequest.findById(requestId);

  if (!request) throw createError('Leave request not found', 404, 'NOT_FOUND');
  requireManagedEmployee(employeeIds, request.employeeId);
  if (request.status !== 'PENDING') {
    throw createError('Request is not pending', 409, 'INVALID_LEAVE_STATE');
  }

  const totalDays = getStoredDuration(request);
  const result = await models.leaveRequest.reviewPending(requestId, request.employeeId, {
      status,
      totalDays,
      reviewedBy: reviewerId,
      reviewedAt: new Date()
  });
  if (result.count !== 1) {
    throw createError('Request is no longer pending', 409, 'INVALID_LEAVE_STATE');
  }

  return models.leaveRequest.findById(requestId, { include: { leaveType: true } });
};

const approveLeave = (leaveRequestId, reviewerEmployeeId, managedEmployeeIds) => (
  reviewLeave(leaveRequestId, reviewerEmployeeId, managedEmployeeIds, 'APPROVED')
);

const rejectLeave = (leaveRequestId, reviewerEmployeeId, managedEmployeeIds) => (
  reviewLeave(leaveRequestId, reviewerEmployeeId, managedEmployeeIds, 'REJECTED')
);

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

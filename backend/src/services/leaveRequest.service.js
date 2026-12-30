const prisma = require('../config/prisma');
const { LEAVE_STATUS } = require('../config/leaveStatus');
const LIMITS = require('../config/leaveAttendanceLimits');
const { createError } = require('../utils/leaveAttendanceErrors');
const { normalizeManagedEmployeeIds } = require('../utils/leaveAttendancePrincipal');
const {
  calculateInclusiveDays,
  parseIsoDate,
  parsePositiveInteger
} = require('../utils/leaveAttendanceValidation');

const requireEmployee = async (employeeId) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  const employee = await prisma.employee.findUnique({ where: { employeeId: id } });
  if (!employee) {
    throw createError('Employee not found', 404, 'NOT_FOUND');
  }
  return id;
};

const requireManagedEmployee = (employeeIds, employeeId) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  if (!employeeIds.includes(id)) {
    throw createError('You are not authorized to manage this employee', 403, 'FORBIDDEN');
  }
};

// Recompute duration from stored dates instead of trusting cached totalDays.
const getStoredDuration = (request) => {
  try {
    return calculateInclusiveDays(request.startDate, request.endDate);
  } catch {
    throw createError('Stored leave request has an invalid date range', 500, 'INVALID_LEAVE_RECORD');
  }
};

// Runs in a Serializable transaction so two overlapping submissions cannot both pass.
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

  if (!reason || reason.length > LIMITS.MAX_REASON_LENGTH) {
    throw createError(
      `reason must be a non-empty string of at most ${LIMITS.MAX_REASON_LENGTH} characters`,
      400,
      'INVALID_INPUT'
    );
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const leaveType = await transaction.leaveType.findUnique({ where: { leaveTypeId } });
      if (!leaveType || !leaveType.isActive) {
        throw createError('Active leave type not found', 404, 'NOT_FOUND');
      }

      // Only PENDING and APPROVED requests block overlapping dates; REJECTED and CANCELLED free them up.
      const overlap = await transaction.leaveRequest.findFirst({
        where: {
          employeeId: id,
          status: { in: [LEAVE_STATUS.PENDING, LEAVE_STATUS.APPROVED] },
          startDate: { lte: endDate },
          endDate: { gte: startDate }
        }
      });
      if (overlap) {
        throw createError('Leave dates overlap with an existing request', 409, 'LEAVE_DATE_CONFLICT');
      }

      return transaction.leaveRequest.create({
        data: {
          employeeId: id,
          leaveTypeId,
          startDate,
          endDate,
          totalDays,
          reason,
          status: LEAVE_STATUS.PENDING
        },
        include: { leaveType: true }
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
  return prisma.leaveRequest.findMany({
    where: { employeeId: id },
    include: { leaveType: true },
    orderBy: { createdAt: 'desc' }
  });
};

// Counts the number of days of a leave request that fall inside a specific calendar year (UTC).
const getDaysInYear = (request, targetYear) => {
  const fullDuration = getStoredDuration(request);
  const yearStart = new Date(Date.UTC(targetYear, 0, 1));
  const yearEnd = new Date(Date.UTC(targetYear, 11, 31));
  const start = request.startDate instanceof Date ? request.startDate : new Date(request.startDate);
  const end = request.endDate instanceof Date ? request.endDate : new Date(request.endDate);

  if (end < yearStart || start > yearEnd) return 0;
  const clampedStart = start < yearStart ? yearStart : start;
  const clampedEnd = end > yearEnd ? yearEnd : end;
  if (clampedStart.getTime() === start.getTime() && clampedEnd.getTime() === end.getTime()) {
    return fullDuration;
  }
  return calculateInclusiveDays(clampedStart, clampedEnd);
};

// Reusable per-leave-type balance calculator (annual entitlement + capped prior-year carry-forward).
const computeBalanceForLeaveType = (leaveType, typeRequests, targetYear) => {
  const used = typeRequests.reduce((sum, request) => sum + getDaysInYear(request, targetYear), 0);

  let carriedForward = 0;
  const allowCarryForward = Boolean(leaveType.allowCarryForward);
  const maxCarryForwardDays = leaveType.maxCarryForwardDays ?? 0;
  if (allowCarryForward && maxCarryForwardDays > 0) {
    const priorYearUsed = typeRequests.reduce((sum, request) => sum + getDaysInYear(request, targetYear - 1), 0);
    const priorRemaining = Math.max(0, leaveType.maxDays - priorYearUsed);
    carriedForward = Math.min(priorRemaining, maxCarryForwardDays);
  }

  const totalEntitlement = leaveType.maxDays + carriedForward;
  return {
    leaveTypeId: leaveType.leaveTypeId,
    leaveType: leaveType.name,
    year: targetYear,
    maxDays: leaveType.maxDays,
    allowCarryForward,
    maxCarryForwardDays,
    carriedForward,
    totalEntitlement,
    used,
    remaining: totalEntitlement - used
  };
};

// Enriches manager queue/decision rows with employeeName and live remaining balance in one batch query.
const attachManagerQueueContext = async (requests) => {
  if (!Array.isArray(requests) || requests.length === 0) return requests;

  const employeeIds = [...new Set(requests.map((request) => request.employeeId))];
  const years = requests
    .map((request) => (request.startDate ? new Date(request.startDate).getUTCFullYear() : NaN))
    .filter((yr) => Number.isInteger(yr));

  let approved = [];
  if (years.length > 0) {
    const minPriorYearStart = new Date(Date.UTC(Math.min(...years) - 1, 0, 1));
    const maxYearEnd = new Date(Date.UTC(Math.max(...years), 11, 31));
    approved = await prisma.leaveRequest.findMany({
      where: {
        employeeId: { in: employeeIds },
        status: LEAVE_STATUS.APPROVED,
        startDate: { lte: maxYearEnd },
        endDate: { gte: minPriorYearStart }
      },
      select: { employeeId: true, leaveTypeId: true, startDate: true, endDate: true }
    });
  }

  return requests.map((request) => {
    const employeeName = request.employee ? request.employee.fullName : null;
    if (!request.leaveType || !request.startDate) {
      return { ...request, employeeName, remainingBalance: null, projectedRemaining: null };
    }

    const targetYear = new Date(request.startDate).getUTCFullYear();
    const matchingApproved = approved.filter(
      (item) => item.employeeId === request.employeeId && item.leaveTypeId === request.leaveTypeId
    );
    const balance = computeBalanceForLeaveType(request.leaveType, matchingApproved, targetYear);
    let projectedRemaining = null;
    if (request.status === LEAVE_STATUS.PENDING) {
      try {
        projectedRemaining = balance.remaining - getDaysInYear(request, targetYear);
      } catch {
        projectedRemaining = null;
      }
    }

    return {
      ...request,
      employeeName,
      remainingBalance: balance.remaining,
      projectedRemaining
    };
  });
};

// Derives annual entitlement, carry-forward from the prior year (capped), used days, and remaining days.
const getLeaveBalance = async (employeeId, year) => {
  const id = await requireEmployee(employeeId);
  const targetYear = year === undefined ? new Date().getUTCFullYear() : parsePositiveInteger(year, 'year');
  if (targetYear < LIMITS.MIN_YEAR || targetYear > LIMITS.MAX_YEAR) {
    throw createError('year is out of range', 400, 'INVALID_DATE_RANGE');
  }

  const leaveTypes = await prisma.leaveType.findMany({ where: { isActive: true } });
  const priorYearStart = new Date(Date.UTC(targetYear - 1, 0, 1));
  const targetYearEnd = new Date(Date.UTC(targetYear, 11, 31));

  const approved = await prisma.leaveRequest.findMany({
    where: {
      employeeId: id,
      status: LEAVE_STATUS.APPROVED,
      startDate: { lte: targetYearEnd },
      endDate: { gte: priorYearStart }
    },
    select: { leaveTypeId: true, startDate: true, endDate: true }
  });

  // Balance is derived from APPROVED requests on every read so it cannot drift.
  return leaveTypes.map((leaveType) => {
    const typeRequests = approved.filter((request) => request.leaveTypeId === leaveType.leaveTypeId);
    return computeBalanceForLeaveType(leaveType, typeRequests, targetYear);
  });
};

// Soft-cancels only a PENDING request owned by the caller so it remains visible in history.
// Runs atomically with a conditional updateMany to prevent race conditions with manager approval.
const cancelLeave = async (employeeId, leaveRequestId) => {
  const id = await requireEmployee(employeeId);
  const requestId = parsePositiveInteger(leaveRequestId, 'leaveRequestId');
  const request = await prisma.leaveRequest.findUnique({ where: { id: requestId } });

  if (!request) throw createError('Leave request not found', 404, 'NOT_FOUND');
  if (request.employeeId !== id) throw createError('Unauthorized', 403, 'FORBIDDEN');
  if (request.status !== LEAVE_STATUS.PENDING) {
    throw createError('Only pending requests can be cancelled', 409, 'INVALID_LEAVE_STATE');
  }

  const result = await prisma.leaveRequest.updateMany({
    where: { id: requestId, employeeId: id, status: LEAVE_STATUS.PENDING },
    data: { status: LEAVE_STATUS.CANCELLED }
  });
  if (result.count !== 1) {
    throw createError('Leave request is no longer pending', 409, 'INVALID_LEAVE_STATE');
  }

  return prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: { leaveType: true }
  });
};

const getPendingLeaves = async (managedEmployeeIds) => {
  const employeeIds = normalizeManagedEmployeeIds(managedEmployeeIds);
  const requests = await prisma.leaveRequest.findMany({
    where: { status: LEAVE_STATUS.PENDING, employeeId: { in: employeeIds } },
    include: {
      leaveType: true,
      employee: { select: { fullName: true } }
    },
    orderBy: { createdAt: 'asc' }
  });
  return attachManagerQueueContext(requests);
};

const getAllLeaves = async (managedEmployeeIds) => {
  const employeeIds = normalizeManagedEmployeeIds(managedEmployeeIds);
  const requests = await prisma.leaveRequest.findMany({
    where: { employeeId: { in: employeeIds } },
    include: {
      leaveType: true,
      employee: { select: { fullName: true } }
    },
    orderBy: { createdAt: 'desc' }
  });
  return attachManagerQueueContext(requests);
};

// Conditional updateMany on status = PENDING prevents two managers deciding the same request.
const reviewLeave = async (leaveRequestId, reviewerEmployeeId, managedEmployeeIds, status) => {
  const requestId = parsePositiveInteger(leaveRequestId, 'leaveRequestId');
  const reviewerId = parsePositiveInteger(reviewerEmployeeId, 'reviewerEmployeeId');
  const employeeIds = normalizeManagedEmployeeIds(managedEmployeeIds);
  const request = await prisma.leaveRequest.findUnique({ where: { id: requestId } });

  if (!request) throw createError('Leave request not found', 404, 'NOT_FOUND');
  requireManagedEmployee(employeeIds, request.employeeId);
  if (request.status !== LEAVE_STATUS.PENDING) {
    throw createError('Request is not pending', 409, 'INVALID_LEAVE_STATE');
  }

  const totalDays = getStoredDuration(request);
  const result = await prisma.leaveRequest.updateMany({
    where: { id: requestId, status: LEAVE_STATUS.PENDING, employeeId: request.employeeId },
    data: {
      status,
      totalDays,
      reviewedBy: reviewerId,
      reviewedAt: new Date()
    }
  });
  if (result.count !== 1) {
    throw createError('Request is no longer pending', 409, 'INVALID_LEAVE_STATE');
  }

  const updated = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: {
      leaveType: true,
      employee: { select: { fullName: true } }
    }
  });
  if (!updated) return updated;
  const [enriched] = await attachManagerQueueContext([updated]);
  return enriched;
};

const approveLeave = (leaveRequestId, reviewerEmployeeId, managedEmployeeIds) => (
  reviewLeave(leaveRequestId, reviewerEmployeeId, managedEmployeeIds, LEAVE_STATUS.APPROVED)
);

const rejectLeave = (leaveRequestId, reviewerEmployeeId, managedEmployeeIds) => (
  reviewLeave(leaveRequestId, reviewerEmployeeId, managedEmployeeIds, LEAVE_STATUS.REJECTED)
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

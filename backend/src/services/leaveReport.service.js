const prisma = require('../config/prisma');
const { LEAVE_STATUS, LEAVE_STATUSES } = require('../config/leaveStatus');
const { createError } = require('../utils/leaveAttendanceErrors');
const { calculateInclusiveDays, parseIsoDate } = require('../utils/leaveAttendanceValidation');

const getLeaveSummary = async ({ from, to, status } = {}) => {
  const where = {};

  if (status !== undefined) {
    if (!LEAVE_STATUSES.includes(status)) {
      throw createError('status must be PENDING, APPROVED, REJECTED or CANCELLED', 400, 'INVALID_INPUT');
    }
    where.status = status;
  }

  const fromDate = from === undefined ? undefined : parseIsoDate(from, 'from');
  const toDate = to === undefined ? undefined : parseIsoDate(to, 'to');
  if (fromDate && toDate && toDate < fromDate) {
    throw createError('to must be on or after from', 400, 'INVALID_DATE_RANGE');
  }
  // Leave that overlaps the requested period
  if (toDate) where.startDate = { lte: toDate };
  if (fromDate) where.endDate = { gte: fromDate };

  const requests = await prisma.leaveRequest.findMany({
    where,
    include: {
      leaveType: { select: { name: true } },
      employee: { select: { fullName: true } },
      reviewer: { select: { fullName: true } }
    },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }]
  });

  const items = requests.map((request) => {
    let durationDays;
    try {
      durationDays = calculateInclusiveDays(request.startDate, request.endDate);
    } catch {
      durationDays = null;
    }
    return {
      leaveRequestId: request.id,
      employeeId: request.employeeId,
      employeeName: request.employee.fullName,
      leaveType: request.leaveType.name,
      reason: request.reason,
      startDate: request.startDate,
      endDate: request.endDate,
      durationDays,
      status: request.status,
      reviewedBy: request.reviewer ? request.reviewer.fullName : null,
      reviewedAt: request.reviewedAt
    };
  });

  const totals = {
    [LEAVE_STATUS.PENDING]: 0,
    [LEAVE_STATUS.APPROVED]: 0,
    [LEAVE_STATUS.REJECTED]: 0,
    [LEAVE_STATUS.CANCELLED]: 0
  };
  items.forEach((item) => { totals[item.status] += 1; });

  return { totals, items };
};

module.exports = { getLeaveSummary };
const prisma = require('../config/prisma');

const applyLeave = async (employeeId, data) => {
  // Overlap check
  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      employeeId,
      status: { not: 'REJECTED' },
      startDate: { lte: new Date(data.endDate) },
      endDate:   { gte: new Date(data.startDate) }
    }
  });
  if (overlap) throw new Error('Leave dates overlap with an existing request');

  // Calculate total days
  const start     = new Date(data.startDate);
  const end       = new Date(data.endDate);
  const totalDays = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;

  return await prisma.leaveRequest.create({
    data: {
      employeeId,
      leaveTypeId: data.leaveTypeId,
      startDate:   new Date(data.startDate),
      endDate:     new Date(data.endDate),
      totalDays,
      reason:      data.reason,
      status:      'PENDING'
    },
    include: { leaveType: true }
  });
};

const getMyLeaves = async (employeeId) => {
  return await prisma.leaveRequest.findMany({
    where: { employeeId },
    include: { leaveType: true },
    orderBy: { createdAt: 'desc' }
  });
};

const getLeaveBalance = async (employeeId) => {
  const leaveTypes = await prisma.leaveType.findMany({
    where: { isActive: true }
  });

  const approved = await prisma.leaveRequest.findMany({
    where: { employeeId, status: 'APPROVED' }
  });

  return leaveTypes.map((lt) => {
    const used = approved
      .filter((r) => r.leaveTypeId === lt.leaveTypeId)
      .reduce((sum, r) => sum + r.totalDays, 0);
    return {
      leaveType:  lt.name,
      maxDays:    lt.maxDays,
      used,
      remaining:  lt.maxDays - used
    };
  });
};

const cancelLeave = async (employeeId, leaveRequestId) => {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: leaveRequestId }
  });

  if (!request) throw new Error('Leave request not found');
  if (request.employeeId !== employeeId) throw new Error('Unauthorized');
  if (request.status !== 'PENDING') throw new Error('Only pending requests can be cancelled');

  return await prisma.leaveRequest.delete({
    where: { id: leaveRequestId }
  });
};

const getPendingLeaves = async () => {
  return await prisma.leaveRequest.findMany({
    where: { status: 'PENDING' },
    include: { leaveType: true },
    orderBy: { createdAt: 'asc' }
  });
};

const getAllLeaves = async () => {
  return await prisma.leaveRequest.findMany({
    include: { leaveType: true },
    orderBy: { createdAt: 'desc' }
  });
};

const approveLeave = async (leaveRequestId, managerId) => {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: leaveRequestId }
  });
  if (!request) throw new Error('Leave request not found');
  if (request.status !== 'PENDING') throw new Error('Request is not pending');

  return await prisma.leaveRequest.update({
    where: { id: leaveRequestId },
    data: {
      status:     'APPROVED',
      reviewedBy: managerId,
      reviewedAt: new Date()
    },
    include: { leaveType: true }
  });
};

const rejectLeave = async (leaveRequestId, managerId) => {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: leaveRequestId }
  });
  if (!request) throw new Error('Leave request not found');
  if (request.status !== 'PENDING') throw new Error('Request is not pending');

  return await prisma.leaveRequest.update({
    where: { id: leaveRequestId },
    data: {
      status:     'REJECTED',
      reviewedBy: managerId,
      reviewedAt: new Date()
    },
    include: { leaveType: true }
  });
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
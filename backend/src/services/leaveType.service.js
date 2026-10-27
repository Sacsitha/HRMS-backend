const prisma = require('../config/prisma');

const getAllLeaveTypes = async () => {
  return await prisma.leaveType.findMany({
    where: { isActive: true },
    orderBy: { leaveTypeId: 'asc' }
  });
};

const getLeaveTypeById = async (id) => {
  return await prisma.leaveType.findUnique({
    where: { leaveTypeId: id }
  });
};

const createLeaveType = async (data) => {
  return await prisma.leaveType.create({
    data: {
      name:        data.name,
      maxDays:     data.maxDays,
      description: data.description || null
    }
  });
};

const updateLeaveType = async (id, data) => {
  return await prisma.leaveType.update({
    where: { leaveTypeId: id },
    data
  });
};

const deleteLeaveType = async (id) => {
  return await prisma.leaveType.update({
    where: { leaveTypeId: id },
    data: { isActive: false }
  });
};

module.exports = {
  getAllLeaveTypes,
  getLeaveTypeById,
  createLeaveType,
  updateLeaveType,
  deleteLeaveType
};
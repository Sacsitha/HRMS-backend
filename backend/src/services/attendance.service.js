const prisma = require('../config/prisma');

const checkIn = async (employeeId) => {
  const now = new Date();
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

  const existing = await prisma.attendance.findFirst({
    where: { employeeId, date: today }
  });
  if (existing) throw new Error('Already checked in today');

  return await prisma.attendance.create({
    data: {
      employeeId,
      date:    today,
      checkIn: new Date(),
      status:  'PRESENT'
    }
  });
};

const checkOut = async (employeeId) => {
  const now = new Date();
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

  const record = await prisma.attendance.findFirst({
    where: { employeeId, date: today }
  });
  if (!record) throw new Error('No check-in found for today');
  if (record.checkOut) throw new Error('Already checked out today');

  const checkOut    = new Date();
  const diffMs      = checkOut - record.checkIn;
  const hoursWorked = Math.round((diffMs / 3600000) * 100) / 100;

  return await prisma.attendance.update({
    where: { id: record.id },
    data:  { checkOut, hoursWorked }
  });
};

const getMyAttendance = async (employeeId, month, year) => {
  const start = new Date(year, month - 1, 1);
  const end   = new Date(year, month, 0, 23, 59, 59);

  return await prisma.attendance.findMany({
    where: {
      employeeId,
      date: { gte: start, lte: end }
    },
    orderBy: { date: 'desc' }
  });
};

const getEmployeeAttendance = async (employeeId, month, year) => {
  const start = new Date(year, month - 1, 1);
  const end   = new Date(year, month, 0, 23, 59, 59);

  return await prisma.attendance.findMany({
    where: {
      employeeId,
      date: { gte: start, lte: end }
    },
    orderBy: { date: 'desc' }
  });
};

const getAttendanceReport = async (month, year) => {
  const start = new Date(year, month - 1, 1);
  const end   = new Date(year, month, 0, 23, 59, 59);

  return await prisma.attendance.findMany({
    where: {
      date: { gte: start, lte: end }
    },
    orderBy: [{ employeeId: 'asc' }, { date: 'desc' }]
  });
};

module.exports = {
  checkIn,
  checkOut,
  getMyAttendance,
  getEmployeeAttendance,
  getAttendanceReport
};
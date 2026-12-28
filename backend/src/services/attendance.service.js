const prisma = require('../config/prisma');
const { ATTENDANCE_STATUS } = require('../config/attendanceStatus');
const LIMITS = require('../config/leaveAttendanceLimits');
const { createError } = require('../utils/leaveAttendanceErrors');
const { normalizeManagedEmployeeIds } = require('../utils/leaveAttendancePrincipal');
const { parsePositiveInteger } = require('../utils/leaveAttendanceValidation');

const requireEmployee = async (employeeId) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  const employee = await prisma.employee.findUnique({ where: { employeeId: id } });
  if (!employee) throw createError('Employee not found', 404, 'NOT_FOUND');
  return id;
};

// Converts month/year to inclusive UTC day boundaries for monthly queries.
const getDateRange = (month, year) => {
  const validMonth = parsePositiveInteger(month, 'month');
  const validYear = parsePositiveInteger(year, 'year');
  if (validMonth > LIMITS.MAX_MONTH || validYear < LIMITS.MIN_YEAR || validYear > LIMITS.MAX_YEAR) {
    throw createError('month or year is out of range', 400, 'INVALID_DATE_RANGE');
  }

  return {
    start: new Date(Date.UTC(validYear, validMonth - 1, 1)),
    end: new Date(Date.UTC(validYear, validMonth, 0))
  };
};

// Uses server UTC time so clients cannot backdate or spoof attendance.
// The unique (employeeId, date) index prevents duplicate check-ins (P2002 -> 409).
const checkIn = async (employeeId) => {
  const id = await requireEmployee(employeeId);
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  try {
    return await prisma.attendance.create({
      data: { employeeId: id, date: today, checkIn: now, status: ATTENDANCE_STATUS.PRESENT }
    });
  } catch (error) {
    if (error.code === 'P2002') {
      throw createError('Already checked in today', 409, 'ATTENDANCE_ALREADY_EXISTS');
    }
    throw error;
  }
};

// Computes hours worked rounded to 2 decimals; conditional updateMany guards
// against two simultaneous check-outs overwriting each other.
const checkOut = async (employeeId) => {
  const id = await requireEmployee(employeeId);
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const record = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId: id, date: today } }
  });

  if (!record) throw createError('No check-in found for today', 404, 'CHECK_IN_NOT_FOUND');
  if (!record.checkIn) throw createError('Check-in time is missing', 409, 'INVALID_ATTENDANCE_STATE');
  if (record.checkOut) throw createError('Already checked out today', 409, 'ALREADY_CHECKED_OUT');

  const hoursWorked = Math.round(((now - record.checkIn) / LIMITS.MS_PER_HOUR) * 100) / 100;
  if (hoursWorked < 0) {
    throw createError('Check-out cannot be before check-in', 409, 'INVALID_ATTENDANCE_STATE');
  }

  const updated = await prisma.attendance.updateMany({
    where: { id: record.id, checkOut: null },
    data: { checkOut: now, hoursWorked }
  });
  if (updated.count !== 1) {
    throw createError('Attendance was already checked out', 409, 'ALREADY_CHECKED_OUT');
  }

  return prisma.attendance.findUnique({ where: { id: record.id } });
};

const getAttendance = async (where, month, year) => {
  const { start, end } = getDateRange(month, year);
  return prisma.attendance.findMany({
    where: { ...where, date: { gte: start, lte: end } },
    orderBy: { date: 'desc' }
  });
};

const getMyAttendance = async (employeeId, month, year) => {
  const id = await requireEmployee(employeeId);
  return getAttendance({ employeeId: id }, month, year);
};

const getEmployeeAttendance = async (employeeId, month, year) => {
  const id = await requireEmployee(employeeId);
  return getAttendance({ employeeId: id }, month, year);
};

const getAttendanceReport = async (month, year, managedEmployeeIds) => {
  const employeeIds = normalizeManagedEmployeeIds(managedEmployeeIds);
  const { start, end } = getDateRange(month, year);

  return prisma.attendance.findMany({
    where: { employeeId: { in: employeeIds }, date: { gte: start, lte: end } },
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

const models = require("../models");
const { createError } = require('../utils/leaveAttendanceErrors');
const { parsePositiveInteger } = require('../utils/leaveAttendanceValidation');

const requireEmployee = async (employeeId) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  const employee = await models.employee.findByEmployeeId(id);
  if (!employee) throw createError('Employee not found', 404, 'NOT_FOUND');
  return id;
};

const getDateRange = (month, year) => {
  // Use UTC boundaries so date filters match the unique employee/day attendance key.
  const validMonth = parsePositiveInteger(month, 'month');
  const validYear = parsePositiveInteger(year, 'year');
  if (validMonth > 12 || validYear < 2000 || validYear > 9999) {
    throw createError('month or year is out of range', 400, 'INVALID_DATE_RANGE');
  }

  return {
    start: new Date(Date.UTC(validYear, validMonth - 1, 1)),
    end: new Date(Date.UTC(validYear, validMonth, 0))
  };
};

const checkIn = async (employeeId) => {
  const id = await requireEmployee(employeeId);
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  try {
    return await models.attendance.createCheckIn(id, today, now);
  } catch (error) {
    if (error.code === 'P2002') {
      throw createError('Already checked in today', 409, 'ATTENDANCE_ALREADY_EXISTS');
    }
    throw error;
  }
};

const checkOut = async (employeeId) => {
  const id = await requireEmployee(employeeId);
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const record = await models.attendance.findForEmployeeDate(id, today);

  if (!record) throw createError('No check-in found for today', 404, 'CHECK_IN_NOT_FOUND');
  if (!record.checkIn) throw createError('Check-in time is missing', 409, 'INVALID_ATTENDANCE_STATE');
  if (record.checkOut) throw createError('Already checked out today', 409, 'ALREADY_CHECKED_OUT');

  // Store hours to two decimal places while rejecting timestamps that would yield negative work time.
  const hoursWorked = Math.round(((now - record.checkIn) / 3600000) * 100) / 100;
  if (hoursWorked < 0) {
    throw createError('Check-out cannot be before check-in', 409, 'INVALID_ATTENDANCE_STATE');
  }

  const updated = await models.attendance.completeCheckOut(record.id, now, hoursWorked);
  if (updated.count !== 1) {
    throw createError('Attendance was already checked out', 409, 'ALREADY_CHECKED_OUT');
  }

  return models.attendance.findById(record.id);
};

const getAttendance = async (where, month, year) => {
  const { start, end } = getDateRange(month, year);
  return models.attendance.listBetween({
    employeeId: where.employeeId,
    start,
    end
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
  if (!Array.isArray(managedEmployeeIds)) {
    throw createError('Verified manager scope is not configured', 503, 'AUTHORIZATION_NOT_CONFIGURED');
  }
  const employeeIds = [...new Set(
    managedEmployeeIds.map((id) => parsePositiveInteger(id, 'managedEmployeeId'))
  )];
  const { start, end } = getDateRange(month, year);

  return models.attendance.listBetween({ employeeIds, start, end });
};

module.exports = {
  checkIn,
  checkOut,
  getMyAttendance,
  getEmployeeAttendance,
  getAttendanceReport
};

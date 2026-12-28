const prisma = require('../config/prisma');
const LIMITS = require('../config/leaveAttendanceLimits');
const { createError } = require('../utils/leaveAttendanceErrors');
const { parsePositiveInteger } = require('../utils/leaveAttendanceValidation');

const validateName = (name) => {
  if (typeof name !== 'string' || name.trim().length === 0 || name.trim().length > LIMITS.MAX_LEAVE_TYPE_NAME_LENGTH) {
    throw createError(
      `name must be a non-empty string of at most ${LIMITS.MAX_LEAVE_TYPE_NAME_LENGTH} characters`,
      400,
      'INVALID_INPUT'
    );
  }
  return name.trim();
};

const validateMaxDays = (maxDays) => {
  if (!Number.isSafeInteger(maxDays) || maxDays < 1 || maxDays > LIMITS.MAX_LEAVE_TYPE_DAYS) {
    throw createError(`maxDays must be an integer between 1 and ${LIMITS.MAX_LEAVE_TYPE_DAYS}`, 400, 'INVALID_INPUT');
  }
  return maxDays;
};

const validateDescription = (description) => {
  if (description === undefined) return undefined;
  if (description !== null && (typeof description !== 'string' || description.length > LIMITS.MAX_LEAVE_TYPE_DESCRIPTION_LENGTH)) {
    throw createError(
      `description must be a string of at most ${LIMITS.MAX_LEAVE_TYPE_DESCRIPTION_LENGTH} characters or null`,
      400,
      'INVALID_INPUT'
    );
  }
  return description === null || description.trim() === '' ? null : description.trim();
};

const handlePrismaError = (error) => {
  if (error.code === 'P2002') {
    throw createError('A leave type with this name already exists', 409, 'DUPLICATE_LEAVE_TYPE');
  }
  if (error.code === 'P2025') {
    throw createError('Leave type not found', 404, 'NOT_FOUND');
  }
  throw error;
};

const getAllLeaveTypes = async () => prisma.leaveType.findMany({
  where: { isActive: true },
  orderBy: { leaveTypeId: 'asc' }
});

const getLeaveTypeById = async (id) => prisma.leaveType.findUnique({
  where: { leaveTypeId: parsePositiveInteger(id, 'id') }
});

// Allow-list supported fields so callers cannot toggle internal flags like isActive.
const createLeaveType = async (data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Request body must be an object', 400, 'INVALID_INPUT');
  }

  const allowedFields = new Set(['name', 'maxDays', 'description']);
  if (Object.keys(data).some((key) => !allowedFields.has(key))) {
    throw createError('Request contains unsupported fields', 400, 'INVALID_INPUT');
  }

  const payload = {
    name: validateName(data.name),
    maxDays: validateMaxDays(data.maxDays)
  };
  const description = validateDescription(data.description);
  if (description !== undefined) payload.description = description;

  try {
    return await prisma.leaveType.create({ data: payload });
  } catch (error) {
    handlePrismaError(error);
  }
};

const updateLeaveType = async (id, data) => {
  const leaveTypeId = parsePositiveInteger(id, 'id');
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Request body must be an object', 400, 'INVALID_INPUT');
  }

  const allowedFields = new Set(['name', 'maxDays', 'description']);
  const fields = Object.keys(data);
  if (fields.length === 0 || fields.some((key) => !allowedFields.has(key))) {
    throw createError('Request must contain supported leave type fields', 400, 'INVALID_INPUT');
  }

  const payload = {};
  if (Object.hasOwn(data, 'name')) payload.name = validateName(data.name);
  if (Object.hasOwn(data, 'maxDays')) payload.maxDays = validateMaxDays(data.maxDays);
  if (Object.hasOwn(data, 'description')) payload.description = validateDescription(data.description);

  try {
    return await prisma.leaveType.update({
      where: { leaveTypeId },
      data: payload
    });
  } catch (error) {
    handlePrismaError(error);
  }
};

// Soft-delete preserves foreign-key references from existing leave requests.
const deleteLeaveType = async (id) => {
  try {
    return await prisma.leaveType.update({
      where: { leaveTypeId: parsePositiveInteger(id, 'id') },
      data: { isActive: false }
    });
  } catch (error) {
    handlePrismaError(error);
  }
};

module.exports = {
  getAllLeaveTypes,
  getLeaveTypeById,
  createLeaveType,
  updateLeaveType,
  deleteLeaveType
};

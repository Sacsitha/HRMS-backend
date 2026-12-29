const prisma = require('../config/prisma');
const LIMITS = require('../config/workScheduleLimits');
const { createError } = require('../utils/leaveAttendanceErrors');
const { parseIsoDate, parsePositiveInteger } = require('../utils/leaveAttendanceValidation');

// --- Validation helpers ---

// Validates schedule name (trimmed, non-empty, bounded length).
const validateName = (name) => {
  if (typeof name !== 'string' || name.trim().length === 0 || name.trim().length > LIMITS.MAX_NAME_LENGTH) {
    throw createError(
      `name must be a non-empty string of at most ${LIMITS.MAX_NAME_LENGTH} characters`,
      400,
      'INVALID_INPUT'
    );
  }
  return name.trim();
};

// Validates strict 24-hour HH:MM format (e.g. "09:00", "22:30").
const validateTime = (value, fieldName) => {
  if (typeof value !== 'string' || !LIMITS.TIME_PATTERN.test(value)) {
    throw createError(`${fieldName} must be in HH:MM 24-hour format`, 400, 'INVALID_INPUT');
  }
  return value;
};

// Rejects zero-length shifts where startTime equals endTime; overnight shifts remain allowed.
const assertValidShiftWindow = (startTime, endTime) => {
  if (startTime === endTime) {
    throw createError('startTime and endTime must not be identical', 400, 'INVALID_INPUT');
  }
};

// Validates late-arrival grace minutes within safe bounds.
const validateGraceMinutes = (value) => {
  if (value === undefined) return LIMITS.DEFAULT_GRACE_MINUTES;
  if (!Number.isSafeInteger(value) || value < 0 || value > LIMITS.MAX_GRACE_MINUTES) {
    throw createError(`graceMinutes must be an integer between 0 and ${LIMITS.MAX_GRACE_MINUTES}`, 400, 'INVALID_INPUT');
  }
  return value;
};

// Normalizes workDays from array or comma-separated string into canonical uppercase CSV.
const validateWorkDays = (value) => {
  if (value === undefined) return LIMITS.DEFAULT_WORK_DAYS.join(',');
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : null;

  if (!raw) {
    throw createError('workDays must be an array or comma-separated string', 400, 'INVALID_INPUT');
  }

  const normalized = [...new Set(raw.map((day) => String(day).trim().toUpperCase()).filter(Boolean))];
  if (
    normalized.length === 0
    || normalized.some((day) => !LIMITS.VALID_WORK_DAYS.includes(day))
  ) {
    throw createError(`workDays must contain valid days: ${LIMITS.VALID_WORK_DAYS.join(', ')}`, 400, 'INVALID_INPUT');
  }

  return normalized.join(',');
};

// Maps Prisma unique/not-found errors to consistent HTTP error codes.
const handleSchedulePrismaError = (error, entityLabel = 'Schedule') => {
  if (error.code === 'P2002') {
    throw createError(`A ${entityLabel.toLowerCase()} with this name already exists`, 409, 'DUPLICATE_SCHEDULE');
  }
  if (error.code === 'P2025') {
    throw createError(`${entityLabel} not found`, 404, 'NOT_FOUND');
  }
  throw error;
};

// --- Schedule CRUD (TC-WS-01 to TC-WS-04) ---

const getAllSchedules = async () => prisma.workSchedule.findMany({
  where: { isActive: true },
  orderBy: { scheduleId: 'asc' }
});

const getScheduleById = async (id) => {
  const scheduleId = parsePositiveInteger(id, 'id');
  const schedule = await prisma.workSchedule.findUnique({ where: { scheduleId } });
  if (!schedule) {
    throw createError('Work schedule not found', 404, 'NOT_FOUND');
  }
  return schedule;
};

// Allow-lists fields so callers cannot mutate internal flags like isActive.
const createSchedule = async (data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Request body must be an object', 400, 'INVALID_INPUT');
  }

  const allowed = new Set(['name', 'startTime', 'endTime', 'graceMinutes', 'workDays']);
  if (Object.keys(data).some((key) => !allowed.has(key))) {
    throw createError('Request contains unsupported fields', 400, 'INVALID_INPUT');
  }

  const startTime = validateTime(data.startTime, 'startTime');
  const endTime = validateTime(data.endTime, 'endTime');
  assertValidShiftWindow(startTime, endTime);

  const payload = {
    name: validateName(data.name),
    startTime,
    endTime,
    graceMinutes: validateGraceMinutes(data.graceMinutes),
    workDays: validateWorkDays(data.workDays)
  };

  try {
    return await prisma.workSchedule.create({ data: payload });
  } catch (error) {
    handleSchedulePrismaError(error, 'Work schedule');
  }
};

// Validates partial updates and checks startTime !== endTime against the resulting record.
const updateSchedule = async (id, data) => {
  const scheduleId = parsePositiveInteger(id, 'id');
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Request body must be an object', 400, 'INVALID_INPUT');
  }

  const allowed = new Set(['name', 'startTime', 'endTime', 'graceMinutes', 'workDays']);
  const fields = Object.keys(data);
  if (fields.length === 0 || fields.some((key) => !allowed.has(key))) {
    throw createError('Request must contain supported work schedule fields', 400, 'INVALID_INPUT');
  }

  const existing = await prisma.workSchedule.findUnique({ where: { scheduleId } });
  if (!existing) {
    throw createError('Work schedule not found', 404, 'NOT_FOUND');
  }

  const payload = {};
  if (Object.hasOwn(data, 'name')) payload.name = validateName(data.name);
  if (Object.hasOwn(data, 'startTime')) payload.startTime = validateTime(data.startTime, 'startTime');
  if (Object.hasOwn(data, 'endTime')) payload.endTime = validateTime(data.endTime, 'endTime');
  if (Object.hasOwn(data, 'graceMinutes')) payload.graceMinutes = validateGraceMinutes(data.graceMinutes);
  if (Object.hasOwn(data, 'workDays')) payload.workDays = validateWorkDays(data.workDays);

  assertValidShiftWindow(payload.startTime ?? existing.startTime, payload.endTime ?? existing.endTime);

  try {
    return await prisma.workSchedule.update({ where: { scheduleId }, data: payload });
  } catch (error) {
    handleSchedulePrismaError(error, 'Work schedule');
  }
};

// Soft-deactivates the schedule so historical assignments remain intact.
const deleteSchedule = async (id) => {
  const scheduleId = parsePositiveInteger(id, 'id');
  try {
    return await prisma.workSchedule.update({
      where: { scheduleId },
      data: { isActive: false }
    });
  } catch (error) {
    handleSchedulePrismaError(error, 'Work schedule');
  }
};

// --- Effective-dated assignments & overlap protection (TC-WS-05 to TC-WS-09) ---

const getAssignments = async ({ employeeId, scheduleId } = {}) => {
  const where = {};
  if (employeeId !== undefined) where.employeeId = parsePositiveInteger(employeeId, 'employeeId');
  if (scheduleId !== undefined) where.scheduleId = parsePositiveInteger(scheduleId, 'scheduleId');

  return prisma.scheduleAssignment.findMany({
    where,
    include: {
      employee: { select: { fullName: true } },
      schedule: true
    },
    orderBy: [{ employeeId: 'asc' }, { effectiveFrom: 'desc' }]
  });
};

// Resolves the single applicable work schedule for an employee on a given UTC date.
const getEffectiveSchedule = async (employeeId, dateStr) => {
  const id = parsePositiveInteger(employeeId, 'employeeId');
  const date = parseIsoDate(dateStr, 'date');

  return prisma.scheduleAssignment.findFirst({
    where: {
      employeeId: id,
      effectiveFrom: { lte: date },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }]
    },
    include: { schedule: true }
  });
};

// Serializable transaction prevents concurrent overlapping assignments (effectiveTo = null = open-ended).
const assignSchedule = async (data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Request body must be an object', 400, 'INVALID_INPUT');
  }

  const employeeId = parsePositiveInteger(data.employeeId, 'employeeId');
  const scheduleId = parsePositiveInteger(data.scheduleId, 'scheduleId');
  const effectiveFrom = parseIsoDate(data.effectiveFrom, 'effectiveFrom');
  const effectiveTo = data.effectiveTo === undefined || data.effectiveTo === null || data.effectiveTo === ''
    ? null
    : parseIsoDate(data.effectiveTo, 'effectiveTo');

  if (effectiveTo && effectiveTo < effectiveFrom) {
    throw createError('effectiveTo must be on or after effectiveFrom', 400, 'INVALID_DATE_RANGE');
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({ where: { employeeId } });
      if (!employee) {
        throw createError('Employee not found', 404, 'NOT_FOUND');
      }

      const schedule = await tx.workSchedule.findUnique({ where: { scheduleId } });
      if (!schedule || !schedule.isActive) {
        throw createError('Active work schedule not found', 404, 'NOT_FOUND');
      }

      // Two intervals [A_from, A_to] and [B_from, B_to] (null = open-ended) overlap iff:
      // (A_to is null OR A_to >= B_from) AND (B_to is null OR B_to >= A_from).
      const overlap = await tx.scheduleAssignment.findFirst({
        where: {
          employeeId,
          AND: [
            { OR: [{ effectiveTo: null }, { effectiveTo: { gte: effectiveFrom } }] },
            ...(effectiveTo ? [{ effectiveFrom: { lte: effectiveTo } }] : [])
          ]
        }
      });

      if (overlap) {
        throw createError(
          'Schedule assignment overlaps with an existing assignment for this employee',
          409,
          'SCHEDULE_OVERLAP'
        );
      }

      return tx.scheduleAssignment.create({
        data: { employeeId, scheduleId, effectiveFrom, effectiveTo },
        include: {
          employee: { select: { fullName: true } },
          schedule: true
        }
      });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error.code === 'P2034') {
      throw createError('Schedule assignment conflicts with another concurrent change', 409, 'SCHEDULE_OVERLAP');
    }
    throw error;
  }
};

const deleteAssignment = async (assignmentId) => {
  const id = parsePositiveInteger(assignmentId, 'assignmentId');
  try {
    return await prisma.scheduleAssignment.delete({ where: { assignmentId: id } });
  } catch (error) {
    handleSchedulePrismaError(error, 'Schedule assignment');
  }
};

module.exports = {
  getAllSchedules,
  getScheduleById,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  getAssignments,
  getEffectiveSchedule,
  assignSchedule,
  deleteAssignment
};

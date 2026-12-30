const prisma = require('../config/prisma');
const LIMITS = require('../config/leaveAttendanceLimits');
const { createError } = require('../utils/leaveAttendanceErrors');
const { parsePositiveInteger } = require('../utils/leaveAttendanceValidation');

const AUDIT_ACTION = Object.freeze({
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DEACTIVATE: 'DEACTIVATE'
});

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

const validateAllowCarryForward = (value) => {
  if (typeof value !== 'boolean') {
    throw createError('allowCarryForward must be a boolean', 400, 'INVALID_INPUT');
  }
  return value;
};

const validateMaxCarryForwardDays = (value) => {
  if (!Number.isSafeInteger(value) || value < 0 || value > LIMITS.MAX_CARRY_FORWARD_DAYS) {
    throw createError(
      `maxCarryForwardDays must be an integer between 0 and ${LIMITS.MAX_CARRY_FORWARD_DAYS}`,
      400,
      'INVALID_INPUT'
    );
  }
  return value;
};

// Enforces coherent carry-forward rules against the resulting leave type policy.
const assertCarryForwardPolicy = (allowCarryForward, maxCarryForwardDays, maxDays) => {
  if (!allowCarryForward && maxCarryForwardDays > 0) {
    throw createError(
      'maxCarryForwardDays must be 0 when allowCarryForward is false',
      400,
      'INVALID_INPUT'
    );
  }
  if (allowCarryForward && maxCarryForwardDays > maxDays) {
    throw createError(
      'maxCarryForwardDays cannot exceed maxDays',
      400,
      'INVALID_INPUT'
    );
  }
};

// Extracts auditable policy fields so audit rows stay concise and consistent.
const pickAuditSnapshot = (record) => {
  if (!record) return null;
  return {
    name: record.name,
    maxDays: record.maxDays,
    description: record.description ?? null,
    allowCarryForward: Boolean(record.allowCarryForward),
    maxCarryForwardDays: record.maxCarryForwardDays ?? 0,
    isActive: record.isActive
  };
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

// Returns chronological audit history for a leave type (newest first).
const getLeaveTypeAudits = async (id) => {
  const leaveTypeId = parsePositiveInteger(id, 'id');
  return prisma.leaveTypeAudit.findMany({
    where: { leaveTypeId },
    orderBy: [{ changedAt: 'desc' }, { auditId: 'desc' }]
  });
};

// Allow-list supported fields so callers cannot toggle internal flags like isActive.
// Mutation and audit write run atomically inside a single transaction.
const createLeaveType = async (data, actorUserId) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Request body must be an object', 400, 'INVALID_INPUT');
  }

  const allowedFields = new Set([
    'name',
    'maxDays',
    'description',
    'allowCarryForward',
    'maxCarryForwardDays'
  ]);
  if (Object.keys(data).some((key) => !allowedFields.has(key))) {
    throw createError('Request contains unsupported fields', 400, 'INVALID_INPUT');
  }

  const maxDays = validateMaxDays(data.maxDays);
  const allowCarryForward = Object.hasOwn(data, 'allowCarryForward')
    ? validateAllowCarryForward(data.allowCarryForward)
    : false;
  const maxCarryForwardDays = Object.hasOwn(data, 'maxCarryForwardDays')
    ? validateMaxCarryForwardDays(data.maxCarryForwardDays)
    : 0;
  assertCarryForwardPolicy(allowCarryForward, maxCarryForwardDays, maxDays);

  const payload = {
    name: validateName(data.name),
    maxDays,
    allowCarryForward,
    maxCarryForwardDays
  };
  const description = validateDescription(data.description);
  if (description !== undefined) payload.description = description;

  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.leaveType.create({ data: payload });
      await tx.leaveTypeAudit.create({
        data: {
          leaveTypeId: created.leaveTypeId,
          actorUserId: parsePositiveInteger(actorUserId, 'actorUserId'),
          action: AUDIT_ACTION.CREATE,
          oldValues: null,
          newValues: pickAuditSnapshot(created)
        }
      });
      return created;
    });
  } catch (error) {
    handlePrismaError(error);
  }
};

// Validates partial updates against the existing record and records an UPDATE audit row atomically.
const updateLeaveType = async (id, data, actorUserId) => {
  const leaveTypeId = parsePositiveInteger(id, 'id');
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Request body must be an object', 400, 'INVALID_INPUT');
  }

  const allowedFields = new Set([
    'name',
    'maxDays',
    'description',
    'allowCarryForward',
    'maxCarryForwardDays'
  ]);
  const fields = Object.keys(data);
  if (fields.length === 0 || fields.some((key) => !allowedFields.has(key))) {
    throw createError('Request must contain supported leave type fields', 400, 'INVALID_INPUT');
  }

  const payload = {};
  if (Object.hasOwn(data, 'name')) payload.name = validateName(data.name);
  if (Object.hasOwn(data, 'maxDays')) payload.maxDays = validateMaxDays(data.maxDays);
  if (Object.hasOwn(data, 'description')) payload.description = validateDescription(data.description);
  if (Object.hasOwn(data, 'allowCarryForward')) {
    payload.allowCarryForward = validateAllowCarryForward(data.allowCarryForward);
  }
  if (Object.hasOwn(data, 'maxCarryForwardDays')) {
    payload.maxCarryForwardDays = validateMaxCarryForwardDays(data.maxCarryForwardDays);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.leaveType.findUnique({ where: { leaveTypeId } });
      if (!existing) {
        throw createError('Leave type not found', 404, 'NOT_FOUND');
      }

      const nextMaxDays = payload.maxDays ?? existing.maxDays;
      const nextAllowCarryForward = payload.allowCarryForward ?? Boolean(existing.allowCarryForward);
      const nextMaxCarryForwardDays = payload.maxCarryForwardDays ?? (existing.maxCarryForwardDays ?? 0);
      assertCarryForwardPolicy(nextAllowCarryForward, nextMaxCarryForwardDays, nextMaxDays);

      const updated = await tx.leaveType.update({
        where: { leaveTypeId },
        data: payload
      });
      await tx.leaveTypeAudit.create({
        data: {
          leaveTypeId,
          actorUserId: parsePositiveInteger(actorUserId, 'actorUserId'),
          action: AUDIT_ACTION.UPDATE,
          oldValues: pickAuditSnapshot(existing),
          newValues: pickAuditSnapshot(updated)
        }
      });
      return updated;
    });
  } catch (error) {
    handlePrismaError(error);
  }
};

// Soft-delete preserves foreign-key references from existing leave requests and logs a DEACTIVATE audit row.
const deleteLeaveType = async (id, actorUserId) => {
  const leaveTypeId = parsePositiveInteger(id, 'id');
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.leaveType.findUnique({ where: { leaveTypeId } });
      if (!existing) {
        throw createError('Leave type not found', 404, 'NOT_FOUND');
      }

      const deactivated = await tx.leaveType.update({
        where: { leaveTypeId },
        data: { isActive: false }
      });
      await tx.leaveTypeAudit.create({
        data: {
          leaveTypeId,
          actorUserId: parsePositiveInteger(actorUserId, 'actorUserId'),
          action: AUDIT_ACTION.DEACTIVATE,
          oldValues: pickAuditSnapshot(existing),
          newValues: pickAuditSnapshot(deactivated)
        }
      });
      return deactivated;
    });
  } catch (error) {
    handlePrismaError(error);
  }
};

module.exports = {
  AUDIT_ACTION,
  getAllLeaveTypes,
  getLeaveTypeById,
  getLeaveTypeAudits,
  createLeaveType,
  updateLeaveType,
  deleteLeaveType
};

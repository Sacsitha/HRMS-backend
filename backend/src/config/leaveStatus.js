const LEAVE_STATUS = Object.freeze({
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED'
});

const LEAVE_STATUSES = Object.freeze(Object.values(LEAVE_STATUS));

module.exports = { LEAVE_STATUS, LEAVE_STATUSES };

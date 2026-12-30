const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');
const ROLES = require('../config/roles');
const leaveTypeController = require('../controllers/leaveType.controller');

const canManageLeaveTypes = authorizeRole(
  ROLES.HR_OFFICER,
  ROLES.HR_MANAGER,
  ROLES.SYSTEM_ADMIN
);

// Any logged-in user may read leave types; HR Officer, HR Manager, and System Admin may change them.
router.use(authenticate);

router.get('/', leaveTypeController.getAllLeaveTypes);
router.get('/:id/audits', canManageLeaveTypes, leaveTypeController.getLeaveTypeAudits);
router.get('/:id', leaveTypeController.getLeaveTypeById);
router.post('/', canManageLeaveTypes, leaveTypeController.createLeaveType);
router.put('/:id', canManageLeaveTypes, leaveTypeController.updateLeaveType);
router.delete('/:id', canManageLeaveTypes, leaveTypeController.deleteLeaveType);

module.exports = router;
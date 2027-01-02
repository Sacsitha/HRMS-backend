const express = require('express');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');
const ROLES = require('../config/roles');
const workScheduleController = require('../controllers/workSchedule.controller');

const router = express.Router();

// HR Officer, HR Manager, and System Admin can manage schedules; any authenticated user can read.
const canManageSchedules = authorizeRole(ROLES.HR_OFFICER, ROLES.HR_MANAGER, ROLES.SYSTEM_ADMIN);

router.use(authenticate);

// Assignment routes are mounted BEFORE /:id so Express does not match "assignments" as an ID.
router.get('/assignments', workScheduleController.getAssignments);
router.get('/assignments/effective', workScheduleController.getEffectiveSchedule);
router.post('/assignments', canManageSchedules, workScheduleController.assignSchedule);
router.delete('/assignments/:assignmentId', canManageSchedules, workScheduleController.deleteAssignment);

// Work schedule CRUD routes.
router.get('/', workScheduleController.getAllSchedules);
router.get('/:id', workScheduleController.getScheduleById);
router.post('/', canManageSchedules, workScheduleController.createSchedule);
router.put('/:id', canManageSchedules, workScheduleController.updateSchedule);
router.delete('/:id', canManageSchedules, workScheduleController.deleteSchedule);

module.exports = router;

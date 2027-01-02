const workScheduleService = require('../services/workSchedule.service');

// --- Work Schedule CRUD (auth & role checks enforced at router) ---

const getAllSchedules = async (req, res, next) => {
  try {
    const schedules = await workScheduleService.getAllSchedules();
    res.status(200).json({ success: true, message: 'Work schedules retrieved', data: schedules });
  } catch (err) { next(err); }
};

const getScheduleById = async (req, res, next) => {
  try {
    const schedule = await workScheduleService.getScheduleById(req.params.id);
    res.status(200).json({ success: true, message: 'Work schedule retrieved', data: schedule });
  } catch (err) { next(err); }
};

const createSchedule = async (req, res, next) => {
  try {
    const schedule = await workScheduleService.createSchedule(req.body);
    res.status(201).json({ success: true, message: 'Work schedule created', data: schedule });
  } catch (err) { next(err); }
};

const updateSchedule = async (req, res, next) => {
  try {
    const schedule = await workScheduleService.updateSchedule(req.params.id, req.body);
    res.status(200).json({ success: true, message: 'Work schedule updated', data: schedule });
  } catch (err) { next(err); }
};

const deleteSchedule = async (req, res, next) => {
  try {
    await workScheduleService.deleteSchedule(req.params.id);
    res.status(200).json({ success: true, message: 'Work schedule deactivated', data: null });
  } catch (err) { next(err); }
};

// --- Effective-dated Schedule Assignments ---

const getAssignments = async (req, res, next) => {
  try {
    const { employeeId, scheduleId } = req.query;
    const assignments = await workScheduleService.getAssignments({ employeeId, scheduleId });
    res.status(200).json({ success: true, message: 'Schedule assignments retrieved', data: assignments });
  } catch (err) { next(err); }
};

const getEffectiveSchedule = async (req, res, next) => {
  try {
    const { employeeId, date } = req.query;
    const assignment = await workScheduleService.getEffectiveSchedule(employeeId, date);
    res.status(200).json({ success: true, message: 'Effective schedule retrieved', data: assignment });
  } catch (err) { next(err); }
};

const assignSchedule = async (req, res, next) => {
  try {
    const assignment = await workScheduleService.assignSchedule(req.body);
    res.status(201).json({ success: true, message: 'Schedule assigned successfully', data: assignment });
  } catch (err) { next(err); }
};

const deleteAssignment = async (req, res, next) => {
  try {
    await workScheduleService.deleteAssignment(req.params.assignmentId);
    res.status(200).json({ success: true, message: 'Schedule assignment removed', data: null });
  } catch (err) { next(err); }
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

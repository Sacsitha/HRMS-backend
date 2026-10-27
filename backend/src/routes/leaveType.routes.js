const express    = require('express');
const router     = express.Router();
const { tempAuth, requireManager } = require('../middleware/tempAuth');
const leaveTypeController = require('../controllers/leaveType.controller');

router.use(tempAuth);

router.get('/',      leaveTypeController.getAllLeaveTypes);
router.get('/:id',   leaveTypeController.getLeaveTypeById);
router.post('/',     requireManager, leaveTypeController.createLeaveType);
router.put('/:id',   requireManager, leaveTypeController.updateLeaveType);
router.delete('/:id',requireManager, leaveTypeController.deleteLeaveType);

module.exports = router;
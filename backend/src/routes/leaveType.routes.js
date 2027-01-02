const express    = require('express');
const router     = express.Router();
const authenticationUnavailable = require('../middleware/authenticationUnavailable');
const leaveTypeController = require('../controllers/leaveType.controller');

// Leave-type reads and writes remain disabled until trusted authentication and manager authorization are wired.
router.use(authenticationUnavailable);

router.get('/',      leaveTypeController.getAllLeaveTypes);
router.get('/:id',   leaveTypeController.getLeaveTypeById);
router.post('/',     leaveTypeController.createLeaveType);
router.put('/:id',   leaveTypeController.updateLeaveType);
router.delete('/:id',leaveTypeController.deleteLeaveType);

module.exports = router;
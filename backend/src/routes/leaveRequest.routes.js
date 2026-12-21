const express    = require('express');
const router     = express.Router();
const authenticate = require('../middleware/authenticate');
const attachLeaveAttendancePrincipal = require('../middleware/leaveAttendancePrincipal');
const leaveRequestController = require('../controllers/leaveRequest.controller');

router.use(authenticate, attachLeaveAttendancePrincipal);
router.post('/apply',         leaveRequestController.applyLeave);
router.get('/my',             leaveRequestController.getMyLeaves);
router.get('/balance',        leaveRequestController.getLeaveBalance);
router.delete('/:id',         leaveRequestController.cancelLeave);
router.get('/pending',          leaveRequestController.getPendingLeaves);
router.get('/all',              leaveRequestController.getAllLeaves);
router.put('/:id/approve',      leaveRequestController.approveLeave);
router.put('/:id/reject',       leaveRequestController.rejectLeave);

module.exports = router;
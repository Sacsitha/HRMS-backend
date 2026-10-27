const express    = require('express');
const router     = express.Router();
const { tempAuth, requireManager } = require('../middleware/tempAuth');
const leaveRequestController = require('../controllers/leaveRequest.controller');

router.use(tempAuth);

router.post('/apply',         leaveRequestController.applyLeave);
router.get('/my',             leaveRequestController.getMyLeaves);
router.get('/balance',        leaveRequestController.getLeaveBalance);
router.delete('/:id',         leaveRequestController.cancelLeave);
router.get('/pending',        requireManager, leaveRequestController.getPendingLeaves);
router.get('/all',            requireManager, leaveRequestController.getAllLeaves);
router.put('/:id/approve',    requireManager, leaveRequestController.approveLeave);
router.put('/:id/reject',     requireManager, leaveRequestController.rejectLeave);

module.exports = router;
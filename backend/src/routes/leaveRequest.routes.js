const express    = require('express');
const router     = express.Router();
const authenticationUnavailable = require('../middleware/authenticationUnavailable');
const leaveRequestController = require('../controllers/leaveRequest.controller');

// Do not accept identity from headers or bodies until this module receives the shared verified principal.
router.use(authenticationUnavailable);

router.post('/apply',         leaveRequestController.applyLeave);
router.get('/my',             leaveRequestController.getMyLeaves);
router.get('/balance',        leaveRequestController.getLeaveBalance);
router.delete('/:id',         leaveRequestController.cancelLeave);
router.get('/pending',          leaveRequestController.getPendingLeaves);
router.get('/all',              leaveRequestController.getAllLeaves);
router.put('/:id/approve',      leaveRequestController.approveLeave);
router.put('/:id/reject',       leaveRequestController.rejectLeave);

module.exports = router;
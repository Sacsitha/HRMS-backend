const leaveReportService = require('../services/leaveReport.service');

// HR Manager summary report with optional from, to, and status filters.
const getLeaveSummary = async (req, res, next) => {
  try {
    const { from, to, status } = req.query;
    const summary = await leaveReportService.getLeaveSummary({ from, to, status });
    res.status(200).json({ success: true, message: 'Leave summary retrieved', data: summary });
  } catch (err) { next(err); }
};

module.exports = { getLeaveSummary };
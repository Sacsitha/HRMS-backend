// Leave and attendance stay closed until verified identity and manager scope are wired into the shared auth flow.
const authenticationUnavailable = (req, res) => {
  res.status(503).json({
    success: false,
    message: 'Verified authentication is not configured for Leave and Attendance',
    error: { code: 'AUTHENTICATION_NOT_CONFIGURED' }
  });
};

module.exports = authenticationUnavailable;

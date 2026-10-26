const tempAuth = (req, res, next) => {
  const userId   = req.headers['x-user-id'];
  const userRole = req.headers['x-user-role'];

  if (!userId || !userRole) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required',
      error: { code: 'MISSING_AUTH_HEADERS' }
    });
  }

  req.user = { id: parseInt(userId), role: userRole };
  next();
};

const requireManager = (req, res, next) => {
  if (req.user.role !== 'MANAGER') {
    return res.status(403).json({
      success: false,
      message: 'Manager access required',
      error: { code: 'FORBIDDEN' }
    });
  }
  next();
};

module.exports = { tempAuth, requireManager };
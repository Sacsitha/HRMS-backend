const getPerformanceContext = (req, res) => {
  const principal = req.performancePrincipal;
  res.json({
    success: true,
    message: "Performance access context retrieved successfully",
    data: {
      employeeId: principal.employeeId ?? null,
      employeeName: principal.employeeName ?? null,
      roles: principal.roles ?? [],
      permissions: principal.permissions,
    },
  });
};

module.exports = { getPerformanceContext };

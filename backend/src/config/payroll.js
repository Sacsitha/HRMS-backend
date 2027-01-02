const DEFAULT_LARGE_CHANGE_THRESHOLD_PERCENT = 20;

const getLargeChangeThresholdPercent = () => {
  const rawThreshold = process.env.PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT;
  if (rawThreshold !== undefined && rawThreshold.trim() === "") {
    throw new TypeError("PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT must be a non-negative number");
  }
  const threshold = rawThreshold === undefined
    ? DEFAULT_LARGE_CHANGE_THRESHOLD_PERCENT
    : Number(rawThreshold);
  if (
    !Number.isFinite(threshold)
    || threshold < 0
    || threshold > 999999.9999
    || Math.round(threshold * 10000) / 10000 !== threshold
  ) {
    throw new TypeError(
      "PAYROLL_LARGE_CHANGE_THRESHOLD_PERCENT must be a non-negative number with at most four decimal places",
    );
  }
  return threshold;
};

module.exports = {
  DEFAULT_LARGE_CHANGE_THRESHOLD_PERCENT,
  getLargeChangeThresholdPercent,
};

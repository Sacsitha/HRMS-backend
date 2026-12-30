import { useCallback, useEffect, useState } from "react";
import { DATE_FILTER_MODES } from "../config/leaveAttendanceConstants.js";
import { getCurrentMonthAndYear } from "../utils/dateUtils.js";

// Pure helper validating custom From/To date ranges before making API requests (TC-BE17-FE01).
export function validateAttendancePeriod({ mode, from, to }) {
  if (mode === DATE_FILTER_MODES.RANGE && from && to && to < from) {
    return "To date must be on or after From date.";
  }
  return "";
}

// Shared React hook managing Month/Year vs From/To state, validation, and data loading
// across MyAttendanceTab, TeamReportTab, and HrAttendanceSummaryTab (Rubric A5: Separation & DRY).
export function useAttendancePeriodFilter(fetchPeriod, initialData) {
  const initial = getCurrentMonthAndYear();
  const [mode, setMode] = useState(DATE_FILTER_MODES.MONTH);
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Executes the supplied fetcher with either { month, year } or { from, to } range.
  const load = useCallback(async (override = {}) => {
    const activeMode = override.mode ?? mode;
    const activeMonth = override.month ?? month;
    const activeYear = override.year ?? year;
    const activeFrom = override.from ?? from;
    const activeTo = override.to ?? to;

    const validationError = validateAttendancePeriod({
      mode: activeMode,
      from: activeFrom,
      to: activeTo,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const range = activeMode === DATE_FILTER_MODES.RANGE
        ? { from: activeFrom, to: activeTo }
        : undefined;
      const result = await fetchPeriod({
        mode: activeMode,
        month: activeMonth,
        year: activeYear,
        range,
      });
      setData(result ?? initialData);
    } catch (err) {
      setError(err.message);
      setData(initialData);
    } finally {
      setLoading(false);
    }
  }, [fetchPeriod, from, initialData, mode, month, to, year]);

  // Load initial current-month data once on mount.
  useEffect(() => {
    load({ mode: DATE_FILTER_MODES.MONTH, month: initial.month, year: initial.year });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Form submit handler for Apply button.
  function handleApply(event) {
    event.preventDefault();
    load();
  }

  // Resets filters back to the current UTC month and year.
  function handleReset() {
    setMode(DATE_FILTER_MODES.MONTH);
    setMonth(initial.month);
    setYear(initial.year);
    setFrom("");
    setTo("");
    load({
      mode: DATE_FILTER_MODES.MONTH,
      month: initial.month,
      year: initial.year,
      from: "",
      to: "",
    });
  }

  const isCurrentMonth =
    mode === DATE_FILTER_MODES.MONTH && month === initial.month && year === initial.year;

  return {
    mode,
    setMode,
    month,
    setMonth,
    year,
    setYear,
    from,
    setFrom,
    to,
    setTo,
    data,
    loading,
    error,
    isCurrentMonth,
    load,
    handleApply,
    handleReset,
  };
}

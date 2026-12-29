import { useCallback, useEffect, useMemo, useState } from "react";
import {
  checkInEmployee,
  checkOutEmployee,
  getAttendanceReport,
  getEmployeeAttendance,
  getMyAttendance,
} from "../api/leaveAttendanceApi.js";
import {
  ATTENDANCE_ACTIONS,
  ATTENDANCE_TABS,
  VALIDATION_LIMITS,
} from "../config/leaveAttendanceConstants.js";
import {
  formatDate,
  formatTime,
  getCurrentMonthAndYear,
  getMonthOptions,
  getTodayAttendanceStatus,
} from "../utils/dateUtils.js";
import { StatusBadge, WorkspaceNotice } from "./LeaveAttendanceUI.jsx";

const MONTH_OPTIONS = getMonthOptions();

// Reusable table displaying attendance records; shows Employee ID column for team reports.
function AttendanceTable({ records, showEmployee = false }) {
  return (
    <div className="data-table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {showEmployee && <th>Employee ID</th>}
            <th>Date</th>
            <th>Check In</th>
            <th>Check Out</th>
            <th>Hours Worked</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => (
            <tr key={record.id}>
              {showEmployee && <td>#{record.employeeId}</td>}
              <td>{formatDate(record.date)}</td>
              <td>{formatTime(record.checkIn)}</td>
              <td>{formatTime(record.checkOut)}</td>
              <td>{record.hoursWorked != null ? record.hoursWorked.toFixed(2) : "—"}</td>
              <td>
                <StatusBadge status={record.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// FE-10 / UC-G05: Self-service monthly attendance history for the authenticated employee.
// Test cases: TC-FE10-01 (load monthly records & compute total/avg hours).
function MyAttendanceTab() {
  // Default month/year picker to the current UTC month and year.
  const initial = getCurrentMonthAndYear();
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // TC-FE10-01: Fetch the logged-in employee's monthly attendance history.
  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getMyAttendance(month, year);
      setRecords(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  // Reload attendance automatically when the user changes month or year.
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Derive total days, total hours, and average hours per completed day for the KPI cards.
  const summary = useMemo(() => {
    const totalHours = records.reduce((sum, r) => sum + (Number(r.hoursWorked) || 0), 0);
    const completedDays = records.filter((r) => r.hoursWorked != null).length;
    return {
      days: records.length,
      totalHours: totalHours.toFixed(2),
      avgHours: completedDays > 0 ? (totalHours / completedDays).toFixed(2) : "0.00",
    };
  }, [records]);

  // TC-FE10-06: Show today's status only when viewing the current UTC month and year.
  const isCurrentMonth = month === initial.month && year === initial.year;
  const todayStatus = useMemo(
    () => (isCurrentMonth ? getTodayAttendanceStatus(records) : null),
    [isCurrentMonth, records],
  );

  return (
    <>
      {error && (
        <WorkspaceNotice variant="error">
          <strong>Unable to load attendance</strong>
          <span>{error}</span>
        </WorkspaceNotice>
      )}

      {/* Section: Monthly summary KPI cards incl. Today's Status (TC-FE10-01 / TC-FE10-06) */}
      <div className="stats-grid" aria-label="Monthly attendance summary">
        {todayStatus && (
          <article className="stat-card">
            <span className="stat-label">Today&apos;s Status</span>
            <strong className="stat-value">{todayStatus.label}</strong>
            <span className="stat-meta">{todayStatus.detail}</span>
          </article>
        )}
        <article className="stat-card">
          <span className="stat-label">Days Recorded</span>
          <strong className="stat-value">{summary.days}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Total Hours</span>
          <strong className="stat-value">{summary.totalHours}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Average Hours / Completed Day</span>
          <strong className="stat-value">{summary.avgHours}</strong>
        </article>
      </div>

      {/* Section: Personal attendance history table with month/year controls */}
      <section className="panel list-panel">
        <div className="panel-heading">
          <div>
            <h2>My Attendance History</h2>
            <p>Attendance is recorded by your Department Manager using server time.</p>
          </div>
          <div className="action-group">
            <select
              aria-label="Select month"
              onChange={(e) => setMonth(Number(e.target.value))}
              value={month}
            >
              {MONTH_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              aria-label="Select year"
              className="year-input"
              max={VALIDATION_LIMITS.MAX_YEAR}
              min={VALIDATION_LIMITS.MIN_YEAR}
              onChange={(e) => setYear(Number(e.target.value))}
              type="number"
              value={year}
            />
            <button
              className="button button-secondary button-sm"
              disabled={loading}
              onClick={loadHistory}
              type="button"
            >
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading attendance records...</div>
        ) : records.length === 0 ? (
          <div className="empty-state">No attendance records found for this month.</div>
        ) : (
          <AttendanceTable records={records} />
        )}
      </section>
    </>
  );
}

// FE-10 / UC-G05: Department Manager check-in/check-out & individual employee lookup.
// Test cases: TC-FE10-02 (check-in using server time), TC-FE10-03 (check-out & hours worked),
// TC-FE10-04 (lookup single employee attendance by month/year).
function RecordAttendanceTab() {
  const initial = getCurrentMonthAndYear();
  // Form state for manager Check-In / Check-Out recording (employeeId only; time is server-side).
  const [employeeId, setEmployeeId] = useState("");
  // Filter & result state for single-employee attendance lookup.
  const [lookupId, setLookupId] = useState("");
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [records, setRecords] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  // Busy indicators & feedback banners.
  const [busyAction, setBusyAction] = useState("");
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // TC-FE10-02 / TC-FE10-03: Validate Employee ID and call manager check-in or check-out.
  async function handleRecord(action) {
    setError("");
    setFeedback("");
    if (!VALIDATION_LIMITS.POSITIVE_INT_PATTERN.test(employeeId.trim())) {
      setError("Enter a valid positive integer Employee ID.");
      return;
    }

    setBusyAction(action);
    try {
      const id = Number(employeeId.trim());
      if (action === ATTENDANCE_ACTIONS.CHECK_IN) {
        const record = await checkInEmployee(id);
        setFeedback(`Checked in employee #${id} at ${formatTime(record.checkIn)}.`);
      } else {
        const record = await checkOutEmployee(id);
        setFeedback(
          `Checked out employee #${id}. Hours worked: ${
            record.hoursWorked != null ? record.hoursWorked.toFixed(2) : "—"
          }.`,
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction("");
    }
  }

  // TC-FE10-04: Query monthly attendance for a specific employee inside manager scope.
  async function handleLookup(event) {
    event.preventDefault();
    setError("");
    setFeedback("");
    if (!VALIDATION_LIMITS.POSITIVE_INT_PATTERN.test(lookupId.trim())) {
      setError("Enter a valid positive integer Employee ID to look up.");
      return;
    }

    setLoadingLookup(true);
    setHasSearched(true);
    try {
      const data = await getEmployeeAttendance(Number(lookupId.trim()), month, year);
      setRecords(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
      setRecords([]);
    } finally {
      setLoadingLookup(false);
    }
  }

  return (
    <>
      {/* Informational notice stating the agreed client attendance rule */}
      <WorkspaceNotice variant="info">
        <strong>Client business rule</strong>
        <span>
          Only the Department Manager records check-in and check-out using the current server
          time. Corrections must be requested from the HR Officer (out of scope for now).
        </span>
      </WorkspaceNotice>

      {error && (
        <WorkspaceNotice variant="error">
          <strong>Attendance action failed</strong>
          <span>{error}</span>
        </WorkspaceNotice>
      )}

      <div className="split-grid">
        {/* Section: Manager check-in / check-out action card (TC-FE10-02 / TC-FE10-03) */}
        <div className="form-card">
          <div className="form-card-heading">
            <div>
              <h3>Record Check-In / Check-Out</h3>
              <p>Server UTC timestamp is used automatically.</p>
            </div>
          </div>

          <label className="field">
            <span>Employee ID <b>*</b></span>
            <input
              inputMode="numeric"
              min="1"
              onChange={(e) => {
                setEmployeeId(e.target.value);
                setError("");
                setFeedback("");
              }}
              placeholder="e.g. 12"
              type="number"
              value={employeeId}
            />
          </label>

          <div className="form-actions">
            <button
              className="button button-primary"
              disabled={Boolean(busyAction)}
              onClick={() => handleRecord(ATTENDANCE_ACTIONS.CHECK_IN)}
              type="button"
            >
              {busyAction === ATTENDANCE_ACTIONS.CHECK_IN ? "Recording..." : "Check In"}
            </button>
            <button
              className="button button-secondary"
              disabled={Boolean(busyAction)}
              onClick={() => handleRecord(ATTENDANCE_ACTIONS.CHECK_OUT)}
              type="button"
            >
              {busyAction === ATTENDANCE_ACTIONS.CHECK_OUT ? "Recording..." : "Check Out"}
            </button>
          </div>

          {feedback && (
            <WorkspaceNotice variant="success">
              <strong>Recorded</strong>
              <span>{feedback}</span>
            </WorkspaceNotice>
          )}
        </div>

        {/* Section: Single-employee monthly attendance lookup (TC-FE10-04) */}
        <section className="panel list-panel">
          <div className="panel-heading">
            <div>
              <h2>Employee Attendance Lookup</h2>
              <p>View monthly records for an employee in your department scope.</p>
            </div>
          </div>

          <form className="inline-filters" onSubmit={handleLookup}>
            <label className="field">
              <span>Employee ID</span>
              <input
                inputMode="numeric"
                min="1"
                onChange={(e) => setLookupId(e.target.value)}
                placeholder="e.g. 12"
                required
                type="number"
                value={lookupId}
              />
            </label>
            <label className="field">
              <span>Month</span>
              <select onChange={(e) => setMonth(Number(e.target.value))} value={month}>
                {MONTH_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Year</span>
              <input
                max={VALIDATION_LIMITS.MAX_YEAR}
                min={VALIDATION_LIMITS.MIN_YEAR}
                onChange={(e) => setYear(Number(e.target.value))}
                type="number"
                value={year}
              />
            </label>
            <button className="button button-primary" disabled={loadingLookup} type="submit">
              {loadingLookup ? "Loading..." : "Search"}
            </button>
          </form>

          {loadingLookup ? (
            <div className="empty-state">Loading employee attendance...</div>
          ) : !hasSearched ? (
            <div className="empty-state">Enter an Employee ID and click Search.</div>
          ) : records.length === 0 ? (
            <div className="empty-state">No attendance records found for this employee.</div>
          ) : (
            <AttendanceTable records={records} />
          )}
        </section>
      </div>
    </>
  );
}

// FE-10 / UC-G05: Monthly attendance report scoped to the manager's department.
// Test cases: TC-FE10-05 (load and filter monthly team report by month/year).
function TeamReportTab() {
  // Month/year filter state and fetched team report rows.
  const initial = getCurrentMonthAndYear();
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // TC-FE10-05: Fetch monthly attendance report scoped to the manager's department.
  const loadReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getAttendanceReport(month, year);
      setRecords(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  // Reload the team report whenever the selected month or year changes.
  useEffect(() => {
    loadReport();
  }, [loadReport]);

  return (
    <>
      {/* Informational notice explaining Department Manager scope enforcement */}
      <WorkspaceNotice variant="info">
        <strong>Department Manager scope</strong>
        <span>
          Team report returns records only for employees in your verified department scope.
          Until employee department mapping is merged, this list remains empty.
        </span>
      </WorkspaceNotice>

      {error && (
        <WorkspaceNotice variant="error">
          <strong>Unable to load team report</strong>
          <span>{error}</span>
        </WorkspaceNotice>
      )}

      {/* Section: Department-scoped monthly attendance table (TC-FE10-05) */}
      <section className="panel list-panel">
        <div className="panel-heading">
          <div>
            <h2>Monthly Team Attendance Report</h2>
            <p>Ordered by employee ID and latest attendance date.</p>
          </div>
          <div className="action-group">
            <select
              aria-label="Select month"
              onChange={(e) => setMonth(Number(e.target.value))}
              value={month}
            >
              {MONTH_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              aria-label="Select year"
              className="year-input"
              max={VALIDATION_LIMITS.MAX_YEAR}
              min={VALIDATION_LIMITS.MIN_YEAR}
              onChange={(e) => setYear(Number(e.target.value))}
              type="number"
              value={year}
            />
            <button
              className="button button-secondary button-sm"
              disabled={loading}
              onClick={loadReport}
              type="button"
            >
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading monthly team report...</div>
        ) : records.length === 0 ? (
          <div className="empty-state">
            No attendance records in your department scope for this period.
          </div>
        ) : (
          <AttendanceTable records={records} showEmployee />
        )}
      </section>
    </>
  );
}

// Main Attendance Management workspace container switching between Employee and Manager views.
export default function AttendanceWorkspace() {
  const [activeTab, setActiveTab] = useState(ATTENDANCE_TABS.MY);

  return (
    <section>
      {/* Page breadcrumb and title header */}
      <header className="page-heading">
        <div>
          <p className="breadcrumbs">
            HRMS <span>/</span> Attendance
          </p>
          <h1>Attendance</h1>
          <p className="page-description">
            Review monthly attendance history, record check-in/out, and inspect team reports.
          </p>
        </div>
      </header>

      {/* Tab switcher: My Attendance, Record Attendance, Team Report (FE-10) */}
      <div className="tab-bar" role="tablist" aria-label="Attendance views">
        <button
          aria-selected={activeTab === ATTENDANCE_TABS.MY}
          className={`tab-button ${activeTab === ATTENDANCE_TABS.MY ? "is-active" : ""}`}
          onClick={() => setActiveTab(ATTENDANCE_TABS.MY)}
          role="tab"
          type="button"
        >
          My Attendance
        </button>
        <button
          aria-selected={activeTab === ATTENDANCE_TABS.RECORD}
          className={`tab-button ${activeTab === ATTENDANCE_TABS.RECORD ? "is-active" : ""}`}
          onClick={() => setActiveTab(ATTENDANCE_TABS.RECORD)}
          role="tab"
          type="button"
        >
          Record Attendance
        </button>
        <button
          aria-selected={activeTab === ATTENDANCE_TABS.REPORT}
          className={`tab-button ${activeTab === ATTENDANCE_TABS.REPORT ? "is-active" : ""}`}
          onClick={() => setActiveTab(ATTENDANCE_TABS.REPORT)}
          role="tab"
          type="button"
        >
          Team Report
        </button>
      </div>

      {/* Render the selected attendance tab panel */}
      {activeTab === ATTENDANCE_TABS.MY && <MyAttendanceTab />}
      {activeTab === ATTENDANCE_TABS.RECORD && <RecordAttendanceTab />}
      {activeTab === ATTENDANCE_TABS.REPORT && <TeamReportTab />}
    </section>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  applyLeave,
  approveLeave,
  cancelLeave,
  getAllLeaves,
  getLeaveBalance,
  getLeaveSummary,
  getLeaveTypes,
  getMyLeaves,
  getPendingLeaves,
  rejectLeave,
} from "../api/leaveAttendanceApi.js";
import {
  APPROVAL_VIEWS,
  LEAVE_STATUS,
  LEAVE_TABS,
  VALIDATION_LIMITS,
} from "../config/leaveAttendanceConstants.js";
import {
  calculateInclusiveDays,
  formatDate,
  formatDateTime,
} from "../utils/dateUtils.js";
import { StatusBadge, WorkspaceNotice } from "./LeaveAttendanceUI.jsx";
import LeavePoliciesTab from "./LeavePoliciesTab.jsx";

// Default blank values used to initialize and reset the leave application form.
const EMPTY_FORM = {
  leaveTypeId: "",
  startDate: "",
  endDate: "",
  reason: "",
};

// Default zeroed summary counts used before the HR report loads or on error.
const EMPTY_TOTALS = { PENDING: 0, APPROVED: 0, REJECTED: 0, CANCELLED: 0 };

// FE-08 / UC-G04: Employee leave balance, application form, history, and cancel pending.
// Test cases: TC-FE08-01 (load types & balances), TC-FE08-02 (submit valid leave),
// TC-FE08-03 (reject invalid dates/empty reason), TC-FE08-04 (show 409 overlap error),
// TC-FE08-05 (cancel own PENDING request only).
function MyLeaveTab() {
  // Data state: fetched leave types, derived balances, and employee's submitted requests.
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [balances, setBalances] = useState([]);
  const [requests, setRequests] = useState([]);
  // Form & UI status state: inputs, loading spinners, status filter, and user-facing alerts.
  const [form, setForm] = useState(EMPTY_FORM);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // TC-FE08-01: Fetch active leave types, derived balances, and personal request history in parallel.
  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [typesData, balanceData, myData] = await Promise.all([
        getLeaveTypes(),
        getLeaveBalance(),
        getMyLeaves(),
      ]);
      setLeaveTypes(Array.isArray(typesData) ? typesData : []);
      setBalances(Array.isArray(balanceData) ? balanceData : []);
      setRequests(Array.isArray(myData) ? myData : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load initial leave data once when the My Leave tab mounts.
  useEffect(() => {
    loadData();
  }, [loadData]);

  // Live inclusive UTC day-count preview shown below the date inputs (TC-FE08-03).
  const previewDays = calculateInclusiveDays(form.startDate, form.endDate);

  // Sync controlled form inputs and clear previous alert messages on edit.
  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setError("");
    setFeedback("");
  }

  // TC-FE08-02 / TC-FE08-03 / TC-FE08-04: Validate inputs client-side, then submit to API.
  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setFeedback("");

    if (!form.leaveTypeId) {
      setError("Please select a leave type.");
      return;
    }
    if (!previewDays) {
      setError("End date must be on or after start date.");
      return;
    }
    const trimmedReason = form.reason.trim();
    if (!trimmedReason) {
      setError("Please enter a reason for your leave request.");
      return;
    }

    setSubmitting(true);
    try {
      await applyLeave({
        leaveTypeId: Number(form.leaveTypeId),
        startDate: form.startDate,
        endDate: form.endDate,
        reason: trimmedReason,
      });
      setForm(EMPTY_FORM);
      setFeedback("Leave request submitted for Department Manager review.");
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  // TC-FE08-05: Cancel only a PENDING leave request owned by the current employee.
  async function handleCancel(id) {
    setError("");
    setFeedback("");
    setCancellingId(id);
    try {
      await cancelLeave(id);
      setFeedback("Pending leave request cancelled.");
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setCancellingId(null);
    }
  }

  // TC-FE08-05: Filter personal leave history by status while keeping cancelled requests visible.
  const visibleRequests = statusFilter
    ? requests.filter((req) => req.status === statusFilter)
    : requests;

  return (
    <>
      {/* Global error banner for API or validation errors */}
      {error && (
        <WorkspaceNotice variant="error">
          <strong>Unable to complete request</strong>
          <span>{error}</span>
        </WorkspaceNotice>
      )}

      {/* Section: Leave balance summary cards with usage progress bar (TC-FE08-01) */}
      {balances.length > 0 && (
        <div className="stats-grid" aria-label="Leave balances">
          {balances.map((item) => {
            const totalEntitlement = item.totalEntitlement ?? item.maxDays;
            const carriedForward = item.carriedForward ?? 0;
            const pct = totalEntitlement > 0
              ? Math.min(100, Math.round((item.used / totalEntitlement) * 100))
              : 0;
            return (
              <article className="stat-card" key={item.leaveType}>
                <span className="stat-label">{item.leaveType}</span>
                <strong className="stat-value">{item.remaining}</strong>
                <span className="stat-meta">
                  {item.used} used of {totalEntitlement} days
                  {carriedForward > 0 ? ` (+${carriedForward} carried forward)` : ""}
                </span>
                <div className="progress-track" aria-hidden="true">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="split-grid">
        {/* Section: Leave application form (TC-FE08-02 / TC-FE08-03 / TC-FE08-04) */}
        <form className="form-card" onSubmit={handleSubmit}>
          <div className="form-card-heading">
            <div>
              <h3>Apply for Leave</h3>
              <p>Both start and end dates are counted inclusively (UTC).</p>
            </div>
          </div>

          <label className="field">
            <span>Leave type <b>*</b></span>
            <select
              name="leaveTypeId"
              onChange={updateField}
              required
              value={form.leaveTypeId}
            >
              <option value="">Select a leave type</option>
              {leaveTypes.map((type) => (
                <option key={type.leaveTypeId} value={type.leaveTypeId}>
                  {type.name} ({type.maxDays} days/yr)
                </option>
              ))}
            </select>
          </label>

          <div className="field-row">
            <label className="field">
              <span>Start date <b>*</b></span>
              <input
                name="startDate"
                onChange={updateField}
                required
                type="date"
                value={form.startDate}
              />
            </label>
            <label className="field">
              <span>End date <b>*</b></span>
              <input
                name="endDate"
                min={form.startDate || undefined}
                onChange={updateField}
                required
                type="date"
                value={form.endDate}
              />
            </label>
          </div>

          {previewDays !== null && (
            <div className="duration-pill">
              Duration: {previewDays} {previewDays === 1 ? "day" : "days"}
            </div>
          )}

          <label className="field">
            <span>Reason <b>*</b></span>
            <textarea
              maxLength={VALIDATION_LIMITS.MAX_REASON_LENGTH}
              name="reason"
              onChange={updateField}
              placeholder="Briefly explain your leave request"
              required
              rows="3"
              value={form.reason}
            />
          </label>

          <div className="form-actions">
            <button
              className="button button-secondary"
              onClick={() => setForm(EMPTY_FORM)}
              type="button"
            >
              Clear
            </button>
            <button
              className="button button-primary"
              disabled={submitting}
              type="submit"
            >
              {submitting ? "Submitting..." : "Submit request"}
            </button>
          </div>

          {feedback && (
            <WorkspaceNotice variant="success">
              <strong>Saved</strong>
              <span>{feedback}</span>
            </WorkspaceNotice>
          )}
        </form>

        {/* Section: Employee's own leave request history and cancel action (TC-FE08-05) */}
        <section className="panel list-panel">
          <div className="panel-heading">
            <div>
              <h2>My Leave Requests</h2>
              <p>Only pending requests can be cancelled. Cancelled requests stay in history.</p>
            </div>
            <div className="action-group">
              <select
                aria-label="Filter leave history by status"
                onChange={(e) => setStatusFilter(e.target.value)}
                value={statusFilter}
              >
                <option value="">All statuses</option>
                <option value={LEAVE_STATUS.PENDING}>PENDING</option>
                <option value={LEAVE_STATUS.APPROVED}>APPROVED</option>
                <option value={LEAVE_STATUS.REJECTED}>REJECTED</option>
                <option value={LEAVE_STATUS.CANCELLED}>CANCELLED</option>
              </select>
              <button
                className="button button-secondary button-sm"
                disabled={loading}
                onClick={loadData}
                type="button"
              >
                Refresh
              </button>
            </div>
          </div>

          {loading ? (
            <div className="empty-state">Loading leave requests...</div>
          ) : visibleRequests.length === 0 ? (
            <div className="empty-state">
              {statusFilter
                ? `No ${statusFilter} leave requests found.`
                : "You have not submitted any leave requests yet."}
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Dates</th>
                    <th>Days</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRequests.map((req) => (
                    <tr key={req.id}>
                      <td>{req.leaveType?.name ?? `#${req.leaveTypeId}`}</td>
                      <td>
                        {formatDate(req.startDate)} – {formatDate(req.endDate)}
                      </td>
                      <td>{req.totalDays}</td>
                      <td className="reason-cell">{req.reason}</td>
                      <td>
                        <StatusBadge status={req.status} />
                      </td>
                      <td>
                        {req.status === LEAVE_STATUS.PENDING ? (
                          <button
                            className="button button-danger button-sm"
                            disabled={cancellingId === req.id}
                            onClick={() => handleCancel(req.id)}
                            type="button"
                          >
                            {cancellingId === req.id ? "Cancelling..." : "Cancel"}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

// FE-09 / UC-G04: Department Manager approval queue (Pending / All).
// Test cases: TC-FE09-01 (toggle Pending/All queue), TC-FE09-02 (approve PENDING request),
// TC-FE09-03 (reject PENDING request / show scope or 409 conflict notice).
function ApprovalsTab() {
  // Toggle between "pending" queue and "all" requests in the manager's department scope.
  const [view, setView] = useState(APPROVAL_VIEWS.PENDING);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // TC-FE09-01: Fetch either pending or all team leave requests based on active view toggle.
  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = view === APPROVAL_VIEWS.PENDING ? await getPendingLeaves() : await getAllLeaves();
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [view]);

  // Refetch queue whenever the Pending/All toggle changes.
  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  // TC-FE09-02 / TC-FE09-03: Submit atomic approve/reject decision, show updated balance, and refresh queue.
  async function handleDecision(id, action) {
    setError("");
    setFeedback("");
    setActingId(id);
    try {
      const updated = action === "approve" ? await approveLeave(id) : await rejectLeave(id);
      const balanceNote = updated && updated.remainingBalance != null
        ? ` Updated balance: ${updated.remainingBalance} days remaining.`
        : "";
      setFeedback(
        action === "approve"
          ? `Leave request #${id} approved.${balanceNote}`
          : `Leave request #${id} rejected.${balanceNote}`,
      );
      await loadQueue();
    } catch (err) {
      setError(err.message);
    } finally {
      setActingId(null);
    }
  }

  return (
    <>
      {/* Informational notice explaining Department Manager scope enforcement */}
      <WorkspaceNotice variant="info">
        <strong>Department Manager scope</strong>
        <span>
          Approvals are restricted to employees in your verified department scope. Until
          employee department mapping is merged on the backend, this queue stays empty by
          design.
        </span>
      </WorkspaceNotice>

      {error && (
        <WorkspaceNotice variant="error">
          <strong>Unable to load manager queue</strong>
          <span>{error}</span>
        </WorkspaceNotice>
      )}

      {feedback && (
        <WorkspaceNotice variant="success">
          <strong>Decision recorded</strong>
          <span>{feedback}</span>
        </WorkspaceNotice>
      )}

      {/* Section: Manager approval table with Pending/All toggle and Approve/Reject actions */}
      <section className={`panel list-panel ${feedback ? "panel-spaced" : ""}`}>
        <div className="panel-heading">
          <div>
            <h2>{view === APPROVAL_VIEWS.PENDING ? "Pending Leave Approvals" : "All Team Leave Requests"}</h2>
            <p>Decisions update PENDING requests atomically to prevent conflicts.</p>
          </div>
          <div className="action-group">
            <button
              className={`button button-sm ${view === APPROVAL_VIEWS.PENDING ? "button-primary" : "button-secondary"}`}
              onClick={() => setView(APPROVAL_VIEWS.PENDING)}
              type="button"
            >
              Pending
            </button>
            <button
              className={`button button-sm ${view === APPROVAL_VIEWS.ALL ? "button-primary" : "button-secondary"}`}
              onClick={() => setView(APPROVAL_VIEWS.ALL)}
              type="button"
            >
              All
            </button>
            <button
              className="button button-secondary button-sm"
              disabled={loading}
              onClick={loadQueue}
              type="button"
            >
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading team leave requests...</div>
        ) : requests.length === 0 ? (
          <div className="empty-state">
            No {view === APPROVAL_VIEWS.PENDING ? "pending " : ""}leave requests in your department scope.
          </div>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Type</th>
                  <th>Dates</th>
                  <th>Days</th>
                  <th>Balance</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => (
                  <tr key={req.id}>
                    <td>{req.employeeName || `#${req.employeeId}`}</td>
                    <td>{req.leaveType?.name ?? `#${req.leaveTypeId}`}</td>
                    <td>
                      {formatDate(req.startDate)} – {formatDate(req.endDate)}
                    </td>
                    <td>{req.totalDays}</td>
                    <td>
                      {req.remainingBalance != null ? (
                        <>
                          {req.remainingBalance} left
                          {req.projectedRemaining != null
                            ? ` (→ ${req.projectedRemaining})`
                            : ""}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="reason-cell">{req.reason}</td>
                    <td>
                      <StatusBadge status={req.status} />
                    </td>
                    <td>
                      {req.status === LEAVE_STATUS.PENDING ? (
                        <div className="action-group">
                          <button
                            className="button button-approve button-sm"
                            disabled={actingId === req.id}
                            onClick={() => handleDecision(req.id, "approve")}
                            type="button"
                          >
                            Approve
                          </button>
                          <button
                            className="button button-danger button-sm"
                            disabled={actingId === req.id}
                            onClick={() => handleDecision(req.id, "reject")}
                            type="button"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

// FE-09: HR Manager Leave Summary Report (GET /api/v1/leave-reports/summary).
// Test cases: TC-FE09-04 (load summary totals & rows), TC-FE09-05 (filter by from/to/status).
function HrSummaryTab() {
  // Filter form state (from date, to date, leave status) and report response state.
  const [filters, setFilters] = useState({ from: "", to: "", status: "" });
  const [totals, setTotals] = useState(EMPTY_TOTALS);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // TC-FE09-04: Query HR Manager leave summary endpoint with optional filters.
  const loadSummary = useCallback(async (activeFilters) => {
    setLoading(true);
    setError("");
    try {
      const data = await getLeaveSummary(activeFilters);
      setTotals(data?.totals ?? EMPTY_TOTALS);
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      setError(err.message);
      setTotals(EMPTY_TOTALS);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load unfiltered summary report on initial tab mount.
  useEffect(() => {
    loadSummary({ from: "", to: "", status: "" });
  }, [loadSummary]);

  // TC-FE09-05: Apply overlap date range and status filters.
  function handleSubmit(event) {
    event.preventDefault();
    loadSummary(filters);
  }

  // Clear all filters and reload the full HR leave summary.
  function handleReset() {
    const empty = { from: "", to: "", status: "" };
    setFilters(empty);
    loadSummary(empty);
  }

  // Sum all status buckets to display total matching requests in the KPI strip.
  const cancelledTotal = totals.CANCELLED ?? 0;
  const grandTotal = totals.PENDING + totals.APPROVED + totals.REJECTED + cancelledTotal;

  return (
    <>
      {error && (
        <WorkspaceNotice variant="error">
          <strong>Unable to load HR leave summary</strong>
          <span>{error}</span>
        </WorkspaceNotice>
      )}

      {/* Section: Summary KPI cards showing totals by leave status (TC-FE09-04) */}
      <div className="stats-grid" aria-label="Leave summary totals">
        <article className="stat-card">
          <span className="stat-label">Total Requests</span>
          <strong className="stat-value">{grandTotal}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Pending</span>
          <strong className="stat-value">{totals.PENDING}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Approved</span>
          <strong className="stat-value">{totals.APPROVED}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Rejected</span>
          <strong className="stat-value">{totals.REJECTED}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-label">Cancelled</span>
          <strong className="stat-value">{cancelledTotal}</strong>
        </article>
      </div>

      {/* Section: Filterable HR leave summary table with reviewer details (TC-FE09-05) */}
      <section className="panel list-panel">
        <div className="panel-heading">
          <div>
            <h2>HR Leave Summary Report</h2>
            <p>Requires HR Manager role. Filters match overlapping leave periods.</p>
          </div>
        </div>

        <form className="inline-filters" onSubmit={handleSubmit}>
          <label className="field">
            <span>From</span>
            <input
              onChange={(e) => setFilters((c) => ({ ...c, from: e.target.value }))}
              type="date"
              value={filters.from}
            />
          </label>
          <label className="field">
            <span>To</span>
            <input
              onChange={(e) => setFilters((c) => ({ ...c, to: e.target.value }))}
              type="date"
              value={filters.to}
            />
          </label>
          <label className="field">
            <span>Status</span>
            <select
              onChange={(e) => setFilters((c) => ({ ...c, status: e.target.value }))}
              value={filters.status}
            >
              <option value="">All statuses</option>
              <option value={LEAVE_STATUS.PENDING}>PENDING</option>
              <option value={LEAVE_STATUS.APPROVED}>APPROVED</option>
              <option value={LEAVE_STATUS.REJECTED}>REJECTED</option>
              <option value={LEAVE_STATUS.CANCELLED}>CANCELLED</option>
            </select>
          </label>
          <button className="button button-primary" disabled={loading} type="submit">
            Apply filters
          </button>
          <button className="button button-secondary" onClick={handleReset} type="button">
            Reset
          </button>
        </form>

        {loading ? (
          <div className="empty-state">Loading summary report...</div>
        ) : items.length === 0 ? (
          <div className="empty-state">No leave records match the selected filters.</div>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Type</th>
                  <th>Dates</th>
                  <th>Days</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Reviewed By</th>
                  <th>Reviewed At</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.leaveRequestId}>
                    <td>{item.employeeName || `#${item.employeeId}`}</td>
                    <td>{item.leaveType}</td>
                    <td>
                      {formatDate(item.startDate)} – {formatDate(item.endDate)}
                    </td>
                    <td>{item.durationDays ?? "—"}</td>
                    <td className="reason-cell">{item.reason}</td>
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                    <td>{item.reviewedBy || "—"}</td>
                    <td>{formatDateTime(item.reviewedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

// Main Leave Management workspace container switching between Employee, Manager, and HR views.
export default function LeaveWorkspace() {
  const [activeTab, setActiveTab] = useState(LEAVE_TABS.MY);

  return (
    <section>
      {/* Page breadcrumb and title header */}
      <header className="page-heading">
        <div>
          <p className="breadcrumbs">
            HRMS <span>/</span> Leave Management
          </p>
          <h1>Leave Management</h1>
          <p className="page-description">
            Apply for leave, track balances, review department requests, and view HR summaries.
          </p>
        </div>
      </header>

      {/* Role-based tab switcher: My Leave (FE-08), Manager Approvals & HR Summary (FE-09) */}
      <div className="tab-bar" role="tablist" aria-label="Leave views">
        <button
          aria-selected={activeTab === LEAVE_TABS.MY}
          className={`tab-button ${activeTab === LEAVE_TABS.MY ? "is-active" : ""}`}
          onClick={() => setActiveTab(LEAVE_TABS.MY)}
          role="tab"
          type="button"
        >
          My Leave
        </button>
        <button
          aria-selected={activeTab === LEAVE_TABS.APPROVALS}
          className={`tab-button ${activeTab === LEAVE_TABS.APPROVALS ? "is-active" : ""}`}
          onClick={() => setActiveTab(LEAVE_TABS.APPROVALS)}
          role="tab"
          type="button"
        >
          Manager Approvals
        </button>
        <button
          aria-selected={activeTab === LEAVE_TABS.SUMMARY}
          className={`tab-button ${activeTab === LEAVE_TABS.SUMMARY ? "is-active" : ""}`}
          onClick={() => setActiveTab(LEAVE_TABS.SUMMARY)}
          role="tab"
          type="button"
        >
          HR Summary
        </button>
        <button
          aria-selected={activeTab === LEAVE_TABS.POLICIES}
          className={`tab-button ${activeTab === LEAVE_TABS.POLICIES ? "is-active" : ""}`}
          onClick={() => setActiveTab(LEAVE_TABS.POLICIES)}
          role="tab"
          type="button"
        >
          Policies
        </button>
      </div>

      {/* Render the selected tab panel */}
      {activeTab === LEAVE_TABS.MY && <MyLeaveTab />}
      {activeTab === LEAVE_TABS.APPROVALS && <ApprovalsTab />}
      {activeTab === LEAVE_TABS.SUMMARY && <HrSummaryTab />}
      {activeTab === LEAVE_TABS.POLICIES && <LeavePoliciesTab />}
    </section>
  );
}

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api.js";

function formatDate(value) {
  return typeof value === "string" ? value.slice(0, 10) : "—";
}

export default function LeaveWorkspace() {
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [balance, setBalance] = useState([]);
  const [requests, setRequests] = useState([]);
  const [form, setForm] = useState({ leaveTypeId: "", startDate: "", endDate: "", reason: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const loadLeaveData = useCallback(async (signal) => {
    const [typesResponse, balanceResponse, requestsResponse] = await Promise.all([
      apiRequest("/api/v1/leave-types", { signal }),
      apiRequest("/api/v1/leave/balance", { signal }),
      apiRequest("/api/v1/leave/my", { signal }),
    ]);
    if (
      !Array.isArray(typesResponse?.data)
      || !Array.isArray(balanceResponse?.data)
      || !Array.isArray(requestsResponse?.data)
    ) {
      throw new Error("The HRMS API returned an unexpected leave response.");
    }
    setLeaveTypes(typesResponse.data);
    setBalance(balanceResponse.data);
    setRequests(requestsResponse.data);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    loadLeaveData(controller.signal)
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setError(requestError.message || "Unable to load leave data.");
          setLeaveTypes([]);
          setBalance([]);
          setRequests([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loadLeaveData, refresh]);

  async function submitLeave(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await apiRequest("/api/v1/leave/apply", { method: "POST", body: form });
      setForm({ leaveTypeId: "", startDate: "", endDate: "", reason: "" });
      setRefresh((attempt) => attempt + 1);
    } catch (requestError) {
      setError(requestError.message || "Unable to submit the leave request.");
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelRequest(id) {
    setError("");
    try {
      await apiRequest(`/api/v1/leave/${id}`, { method: "DELETE" });
      setRefresh((attempt) => attempt + 1);
    } catch (requestError) {
      setError(requestError.message || "Unable to cancel the leave request.");
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="breadcrumbs">Employee <span>/</span> Leave</div>
          <h1>Leave</h1>
          <p className="page-description">Your leave balance and requests from the HRMS API.</p>
        </div>
      </div>
      {error && (
        <div className="api-page-error" role="alert">
          {error}{" "}
          <button className="text-button" onClick={() => setRefresh((attempt) => attempt + 1)} type="button">
            Retry
          </button>
        </div>
      )}
      {loading && <p className="result-summary">Loading leave data…</p>}
      <section aria-label="Leave balance" className="training-stats">
        {balance.map((item) => (
          <div className="training-stat" key={item.leaveType}>
            <span className="training-stat-label">{item.leaveType}</span>
            <strong>{item.remaining} / {item.maxDays}</strong>
            <span>{item.used} days used</span>
          </div>
        ))}
      </section>
      <div className="forms-grid">
        <form className="form-card" onSubmit={submitLeave}>
          <div className="form-card-heading">
            <div><h3>Request leave</h3><p>Submit a request for review</p></div>
          </div>
          <label className="field">
            <span>Leave type</span>
            <select
              onChange={(event) => setForm((current) => ({ ...current, leaveTypeId: event.target.value }))}
              required
              value={form.leaveTypeId}
            >
              <option value="">Select leave type</option>
              {leaveTypes.map((type) => (
                <option key={type.leaveTypeId} value={type.leaveTypeId}>{type.name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Start date</span>
            <input
              onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value }))}
              required
              type="date"
              value={form.startDate}
            />
          </label>
          <label className="field">
            <span>End date</span>
            <input
              min={form.startDate || undefined}
              onChange={(event) => setForm((current) => ({ ...current, endDate: event.target.value }))}
              required
              type="date"
              value={form.endDate}
            />
          </label>
          <label className="field">
            <span>Reason</span>
            <textarea
              maxLength={2000}
              onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))}
              required
              rows="3"
              value={form.reason}
            />
          </label>
          <button className="button button-primary" disabled={submitting || loading || !leaveTypes.length} type="submit">
            {submitting ? "Submitting…" : "Submit request"}
          </button>
        </form>
        <section aria-label="My leave requests" className="panel list-panel">
          <div className="panel-heading">
            <div><h2>My requests</h2><p>Leave requests recorded by HRMS</p></div>
          </div>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Type</th><th>Start</th><th>End</th><th>Days</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id}>
                    <td>{request.leaveType?.name || "—"}</td>
                    <td>{formatDate(request.startDate)}</td>
                    <td>{formatDate(request.endDate)}</td>
                    <td>{request.totalDays}</td>
                    <td>{request.status}</td>
                    <td>
                      {request.status === "PENDING" && (
                        <button className="text-button" onClick={() => cancelRequest(request.id)} type="button">
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && !error && !requests.length && (
                  <tr><td className="empty-state" colSpan="6">No leave requests found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

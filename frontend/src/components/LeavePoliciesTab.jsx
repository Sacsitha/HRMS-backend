import { useCallback, useEffect, useState } from "react";
import {
  createLeaveType,
  deleteLeaveType,
  getLeaveTypeAudits,
  getLeaveTypes,
  updateLeaveType,
} from "../api/leaveAttendanceApi.js";
import { LEAVE_POLICY_LIMITS } from "../config/leaveAttendanceConstants.js";
import { formatDateTime } from "../utils/dateUtils.js";
import { StatusBadge, WorkspaceNotice } from "./LeaveAttendanceUI.jsx";

const EMPTY_POLICY_FORM = {
  name: "",
  maxDays: 14,
  description: "",
  allowCarryForward: false,
  maxCarryForwardDays: 0,
};

// HP-4 / UC-G04: Leave type CRUD, annual entitlements, carry-forward policy, and audit history.
// Test cases: TC-LT-FE01 (list policies), TC-LT-FE02 (create/update policy with carry-forward),
// TC-LT-FE03 (deactivate policy), TC-LT-FE04 (inspect audit history).
export default function LeavePoliciesTab() {
  // Active leave types and form state.
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_POLICY_FORM);
  // Selected leave type audit trail state.
  const [selectedAuditType, setSelectedAuditType] = useState(null);
  const [audits, setAudits] = useState([]);
  // Loading & notification state.
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingAudits, setLoadingAudits] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // TC-LT-FE01: Fetch all active leave types and their configured carry-forward policies.
  const loadTypes = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getLeaveTypes();
      setLeaveTypes(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTypes();
  }, [loadTypes]);

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_POLICY_FORM);
  }

  // Populate the form with an existing leave type for editing.
  function startEdit(type) {
    setEditingId(type.leaveTypeId);
    setForm({
      name: type.name,
      maxDays: type.maxDays,
      description: type.description || "",
      allowCarryForward: Boolean(type.allowCarryForward),
      maxCarryForwardDays: type.maxCarryForwardDays ?? 0,
    });
    setError("");
    setFeedback("");
  }

  // TC-LT-FE02: Validate carry-forward rules client-side, then create or update policy.
  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setFeedback("");

    const trimmedName = form.name.trim();
    const maxDays = Number(form.maxDays);
    const maxCarryForwardDays = form.allowCarryForward ? Number(form.maxCarryForwardDays) : 0;

    if (!trimmedName) {
      setError("Leave type name is required.");
      return;
    }
    if (!Number.isInteger(maxDays) || maxDays < 1 || maxDays > LEAVE_POLICY_LIMITS.MAX_DAYS) {
      setError(`Annual entitlement must be between 1 and ${LEAVE_POLICY_LIMITS.MAX_DAYS} days.`);
      return;
    }
    if (
      form.allowCarryForward
      && (!Number.isInteger(maxCarryForwardDays)
        || maxCarryForwardDays < 0
        || maxCarryForwardDays > maxDays)
    ) {
      setError("Carry-forward cap must be an integer between 0 and the annual entitlement.");
      return;
    }

    const payload = {
      name: trimmedName,
      maxDays,
      description: form.description.trim() || null,
      allowCarryForward: Boolean(form.allowCarryForward),
      maxCarryForwardDays,
    };

    setSaving(true);
    try {
      if (editingId) {
        await updateLeaveType(editingId, payload);
        setFeedback(`Updated leave policy "${trimmedName}".`);
      } else {
        await createLeaveType(payload);
        setFeedback(`Created leave policy "${trimmedName}".`);
      }
      resetForm();
      await loadTypes();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // TC-LT-FE03: Soft-deactivate a leave type so historical requests stay intact.
  async function handleDeactivate(type) {
    setError("");
    setFeedback("");
    try {
      await deleteLeaveType(type.leaveTypeId);
      if (editingId === type.leaveTypeId) resetForm();
      setFeedback(`Deactivated leave policy "${type.name}".`);
      await loadTypes();
    } catch (err) {
      setError(err.message);
    }
  }

  // TC-LT-FE04: Fetch audit log entries for a leave policy (requires HR Officer/Manager/Admin).
  async function handleViewAudits(type) {
    setSelectedAuditType(type);
    setLoadingAudits(true);
    setError("");
    try {
      const data = await getLeaveTypeAudits(type.leaveTypeId);
      setAudits(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
      setAudits([]);
    } finally {
      setLoadingAudits(false);
    }
  }

  return (
    <div className="section-stack">
      {/* Authorization & auditing rule notice */}
      <WorkspaceNotice variant="info">
        <strong>Leave policy administration</strong>
        <span>
          HR Officer, HR Manager, and System Admin can configure entitlements and carry-forward
          rules. Every change is recorded in the policy audit trail automatically.
        </span>
      </WorkspaceNotice>

      {error && (
        <WorkspaceNotice variant="error">
          <strong>Leave policy error</strong>
          <span>{error}</span>
        </WorkspaceNotice>
      )}

      {feedback && (
        <WorkspaceNotice variant="success">
          <strong>Saved</strong>
          <span>{feedback}</span>
        </WorkspaceNotice>
      )}

      {/* Section: Policy configuration form and active leave types table (TC-LT-FE01 / FE02 / FE03) */}
      <div className="split-grid">
        <form className="form-card" onSubmit={handleSubmit}>
          <div className="form-card-heading">
            <div>
              <h3>{editingId ? "Edit Leave Type" : "Add Leave Type"}</h3>
              <p>Configure annual entitlement days and carry-forward cap.</p>
            </div>
          </div>

          <label className="field">
            <span>Leave type name <b>*</b></span>
            <input
              maxLength={LEAVE_POLICY_LIMITS.MAX_NAME_LENGTH}
              onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))}
              placeholder="e.g. Annual Leave"
              required
              value={form.name}
            />
          </label>

          <label className="field">
            <span>Annual entitlement (days) <b>*</b></span>
            <input
              max={LEAVE_POLICY_LIMITS.MAX_DAYS}
              min={1}
              onChange={(e) => setForm((c) => ({ ...c, maxDays: e.target.value }))}
              required
              type="number"
              value={form.maxDays}
            />
          </label>

          <label className="checkbox-field">
            <input
              checked={form.allowCarryForward}
              onChange={(e) => setForm((c) => ({
                ...c,
                allowCarryForward: e.target.checked,
                maxCarryForwardDays: e.target.checked ? c.maxCarryForwardDays : 0,
              }))}
              type="checkbox"
            />
            <span>Allow unused days to carry forward to the next year</span>
          </label>

          {form.allowCarryForward && (
            <label className="field">
              <span>Max carry-forward days</span>
              <input
                max={Math.min(Number(form.maxDays) || LEAVE_POLICY_LIMITS.MAX_CARRY_FORWARD_DAYS, LEAVE_POLICY_LIMITS.MAX_CARRY_FORWARD_DAYS)}
                min={0}
                onChange={(e) => setForm((c) => ({ ...c, maxCarryForwardDays: e.target.value }))}
                type="number"
                value={form.maxCarryForwardDays}
              />
            </label>
          )}

          <label className="field">
            <span>Description</span>
            <textarea
              maxLength={LEAVE_POLICY_LIMITS.MAX_DESCRIPTION_LENGTH}
              onChange={(e) => setForm((c) => ({ ...c, description: e.target.value }))}
              placeholder="Optional policy notes for employees and HR"
              rows="2"
              value={form.description}
            />
          </label>

          <div className="form-actions">
            {editingId && (
              <button className="button button-secondary" onClick={resetForm} type="button">
                Cancel
              </button>
            )}
            <button className="button button-primary" disabled={saving} type="submit">
              {saving ? "Saving..." : editingId ? "Update policy" : "Create policy"}
            </button>
          </div>
        </form>

        <section className="panel list-panel">
          <div className="panel-heading">
            <div>
              <h2>Configured Leave Policies</h2>
              <p>Active leave types selectable in the application form.</p>
            </div>
            <button
              className="button button-secondary button-sm"
              disabled={loading}
              onClick={loadTypes}
              type="button"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="empty-state">Loading leave policies...</div>
          ) : leaveTypes.length === 0 ? (
            <div className="empty-state">No active leave types configured yet.</div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Leave Type</th>
                    <th>Entitlement</th>
                    <th>Carry-Forward</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leaveTypes.map((type) => (
                    <tr key={type.leaveTypeId}>
                      <td>{type.name}</td>
                      <td>{type.maxDays} days / yr</td>
                      <td>
                        {type.allowCarryForward
                          ? `Up to ${type.maxCarryForwardDays ?? 0} days`
                          : "Disabled"}
                      </td>
                      <td>
                        <div className="action-group">
                          <button
                            className="button button-secondary button-sm"
                            onClick={() => startEdit(type)}
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            className="button button-secondary button-sm"
                            onClick={() => handleViewAudits(type)}
                            type="button"
                          >
                            History
                          </button>
                          <button
                            className="button button-danger button-sm"
                            onClick={() => handleDeactivate(type)}
                            type="button"
                          >
                            Deactivate
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Section: Policy audit history panel (TC-LT-FE04) */}
      {selectedAuditType && (
        <section className="panel list-panel">
          <div className="panel-heading">
            <div>
              <h2>Audit History: {selectedAuditType.name}</h2>
              <p>Atomic change log recorded on every create, update, and deactivation.</p>
            </div>
            <button
              className="button button-secondary button-sm"
              onClick={() => setSelectedAuditType(null)}
              type="button"
            >
              Close
            </button>
          </div>

          {loadingAudits ? (
            <div className="empty-state">Loading audit history...</div>
          ) : audits.length === 0 ? (
            <div className="empty-state">No audit records found for this leave type.</div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Action</th>
                    <th>Actor User ID</th>
                    <th>Changes</th>
                  </tr>
                </thead>
                <tbody>
                  {audits.map((entry) => (
                    <tr key={entry.auditId}>
                      <td>{formatDateTime(entry.changedAt)}</td>
                      <td>
                        <StatusBadge status={entry.action} />
                      </td>
                      <td>#{entry.actorUserId}</td>
                      <td className="reason-cell">
                        {entry.newValues
                          ? `${entry.newValues.maxDays} days/yr, carry-forward: ${
                            entry.newValues.allowCarryForward
                              ? `up to ${entry.newValues.maxCarryForwardDays}`
                              : "off"
                          }`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

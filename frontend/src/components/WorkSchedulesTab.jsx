import { useCallback, useEffect, useState } from "react";
import {
  assignWorkSchedule,
  createWorkSchedule,
  deleteScheduleAssignment,
  deleteWorkSchedule,
  getEffectiveSchedule,
  getScheduleAssignments,
  getWorkSchedules,
  updateWorkSchedule,
} from "../api/leaveAttendanceApi.js";
import {
  VALIDATION_LIMITS,
  WORK_SCHEDULE_DEFAULTS,
} from "../config/leaveAttendanceConstants.js";
import { formatDate } from "../utils/dateUtils.js";
import { WorkspaceNotice } from "./LeaveAttendanceUI.jsx";

const EMPTY_SCHEDULE_FORM = {
  name: "",
  startTime: WORK_SCHEDULE_DEFAULTS.START_TIME,
  endTime: WORK_SCHEDULE_DEFAULTS.END_TIME,
  graceMinutes: WORK_SCHEDULE_DEFAULTS.GRACE_MINUTES,
  workDays: [...WORK_SCHEDULE_DEFAULTS.DEFAULT_DAYS],
};

const EMPTY_ASSIGNMENT_FORM = {
  employeeId: "",
  scheduleId: "",
  effectiveFrom: "",
  effectiveTo: "",
};

// HP-5 / UC-G05: Work Schedule CRUD, effective-dated shift assignments, and active shift lookup.
// Test cases: TC-WS-FE01 (load schedules & assignments), TC-WS-FE02 (create/edit/deactivate shift),
// TC-WS-FE03 (assign effective-dated shift & show 409 overlap), TC-WS-FE04 (remove assignment),
// TC-WS-FE05 (resolve effective shift for employee & date).
export default function WorkSchedulesTab() {
  // Server data state: active schedules and effective-dated assignments.
  const [schedules, setSchedules] = useState([]);
  const [assignments, setAssignments] = useState([]);
  // Schedule CRUD form & editing state.
  const [editingId, setEditingId] = useState(null);
  const [scheduleForm, setScheduleForm] = useState(EMPTY_SCHEDULE_FORM);
  // Assignment form state.
  const [assignForm, setAssignForm] = useState(EMPTY_ASSIGNMENT_FORM);
  // Effective shift lookup state.
  const [lookup, setLookup] = useState({ employeeId: "", date: "" });
  const [effectiveResult, setEffectiveResult] = useState(undefined);
  // UI status banners & loading indicators.
  const [loading, setLoading] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // TC-WS-FE01: Load active work schedules and shift assignments in parallel.
  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [schedData, assignData] = await Promise.all([
        getWorkSchedules(),
        getScheduleAssignments(),
      ]);
      setSchedules(Array.isArray(schedData) ? schedData : []);
      setAssignments(Array.isArray(assignData) ? assignData : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Toggle a weekday chip inside the schedule form.
  function toggleWorkDay(day) {
    setScheduleForm((current) => {
      const exists = current.workDays.includes(day);
      const next = exists
        ? current.workDays.filter((item) => item !== day)
        : [...current.workDays, day];
      return { ...current, workDays: next };
    });
    setError("");
    setFeedback("");
  }

  function resetScheduleForm() {
    setEditingId(null);
    setScheduleForm(EMPTY_SCHEDULE_FORM);
  }

  // Load an existing schedule row into the CRUD form for editing.
  function startEdit(schedule) {
    setEditingId(schedule.scheduleId);
    setScheduleForm({
      name: schedule.name,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      graceMinutes: schedule.graceMinutes,
      workDays: schedule.workDays ? schedule.workDays.split(",") : [...WORK_SCHEDULE_DEFAULTS.DEFAULT_DAYS],
    });
    setError("");
    setFeedback("");
  }

  // TC-WS-FE02: Validate and create or update a work schedule.
  async function handleSaveSchedule(event) {
    event.preventDefault();
    setError("");
    setFeedback("");

    const trimmedName = scheduleForm.name.trim();
    if (!trimmedName) {
      setError("Schedule name is required.");
      return;
    }
    if (scheduleForm.startTime === scheduleForm.endTime) {
      setError("Start time and end time cannot be identical.");
      return;
    }
    if (scheduleForm.workDays.length === 0) {
      setError("Select at least one working day.");
      return;
    }

    const payload = {
      name: trimmedName,
      startTime: scheduleForm.startTime,
      endTime: scheduleForm.endTime,
      graceMinutes: Number(scheduleForm.graceMinutes),
      workDays: scheduleForm.workDays,
    };

    setSavingSchedule(true);
    try {
      if (editingId) {
        await updateWorkSchedule(editingId, payload);
        setFeedback(`Updated work schedule "${trimmedName}".`);
      } else {
        await createWorkSchedule(payload);
        setFeedback(`Created work schedule "${trimmedName}".`);
      }
      resetScheduleForm();
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingSchedule(false);
    }
  }

  // Soft-deactivate a schedule so historical assignments remain intact.
  async function handleDeactivateSchedule(schedule) {
    setError("");
    setFeedback("");
    try {
      await deleteWorkSchedule(schedule.scheduleId);
      if (editingId === schedule.scheduleId) resetScheduleForm();
      setFeedback(`Deactivated work schedule "${schedule.name}".`);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  // TC-WS-FE03: Assign an effective-dated schedule (open-ended if effectiveTo is blank).
  async function handleAssign(event) {
    event.preventDefault();
    setError("");
    setFeedback("");

    if (!VALIDATION_LIMITS.POSITIVE_INT_PATTERN.test(assignForm.employeeId.trim())) {
      setError("Enter a valid positive integer Employee ID.");
      return;
    }
    if (!assignForm.scheduleId) {
      setError("Please select a work schedule.");
      return;
    }
    if (!assignForm.effectiveFrom) {
      setError("Effective From date is required.");
      return;
    }
    if (assignForm.effectiveTo && assignForm.effectiveTo < assignForm.effectiveFrom) {
      setError("Effective To date must be on or after Effective From.");
      return;
    }

    setSavingAssignment(true);
    try {
      await assignWorkSchedule({
        employeeId: Number(assignForm.employeeId.trim()),
        scheduleId: Number(assignForm.scheduleId),
        effectiveFrom: assignForm.effectiveFrom,
        effectiveTo: assignForm.effectiveTo || null,
      });
      setAssignForm(EMPTY_ASSIGNMENT_FORM);
      setFeedback("Shift assignment saved.");
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAssignment(false);
    }
  }

  // TC-WS-FE04: Remove an existing shift assignment.
  async function handleDeleteAssignment(assignmentId) {
    setError("");
    setFeedback("");
    try {
      await deleteScheduleAssignment(assignmentId);
      setFeedback(`Removed assignment #${assignmentId}.`);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  // TC-WS-FE05: Resolve which single schedule applies to an employee on a specific date.
  async function handleEffectiveLookup(event) {
    event.preventDefault();
    setError("");
    setFeedback("");
    if (!VALIDATION_LIMITS.POSITIVE_INT_PATTERN.test(lookup.employeeId.trim())) {
      setError("Enter a valid positive integer Employee ID to look up.");
      return;
    }
    if (!lookup.date) {
      setError("Select a date to check the effective shift.");
      return;
    }

    setLookingUp(true);
    try {
      const result = await getEffectiveSchedule(Number(lookup.employeeId.trim()), lookup.date);
      setEffectiveResult(result || null);
    } catch (err) {
      setError(err.message);
      setEffectiveResult(undefined);
    } finally {
      setLookingUp(false);
    }
  }

  return (
    <div className="section-stack">
      {/* Authorization & overlap rule summary notice */}
      <WorkspaceNotice variant="info">
        <strong>Schedule management rules</strong>
        <span>
          HR Officer, HR Manager, and System Admin can create shifts and assign effective dates.
          Overlapping assignments for the same employee are rejected so only one shift applies on
          any date.
        </span>
      </WorkspaceNotice>

      {error && (
        <WorkspaceNotice variant="error">
          <strong>Work schedule error</strong>
          <span>{error}</span>
        </WorkspaceNotice>
      )}

      {feedback && (
        <WorkspaceNotice variant="success">
          <strong>Saved</strong>
          <span>{feedback}</span>
        </WorkspaceNotice>
      )}

      {/* Section: Schedule CRUD form and active schedule catalog (TC-WS-FE02) */}
      <div className="split-grid">
        <form className="form-card" onSubmit={handleSaveSchedule}>
          <div className="form-card-heading">
            <div>
              <h3>{editingId ? "Edit Work Schedule" : "Create Work Schedule"}</h3>
              <p>Overnight shifts are supported (e.g. 22:00 to 06:00).</p>
            </div>
          </div>

          <label className="field">
            <span>Schedule name <b>*</b></span>
            <input
              maxLength={WORK_SCHEDULE_DEFAULTS.MAX_NAME_LENGTH}
              onChange={(e) => setScheduleForm((c) => ({ ...c, name: e.target.value }))}
              placeholder="e.g. Day Shift"
              required
              value={scheduleForm.name}
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span>Start time <b>*</b></span>
              <input
                onChange={(e) => setScheduleForm((c) => ({ ...c, startTime: e.target.value }))}
                required
                type="time"
                value={scheduleForm.startTime}
              />
            </label>
            <label className="field">
              <span>End time <b>*</b></span>
              <input
                onChange={(e) => setScheduleForm((c) => ({ ...c, endTime: e.target.value }))}
                required
                type="time"
                value={scheduleForm.endTime}
              />
            </label>
          </div>

          <label className="field">
            <span>Grace period (minutes)</span>
            <input
              max={WORK_SCHEDULE_DEFAULTS.MAX_GRACE_MINUTES}
              min={0}
              onChange={(e) => setScheduleForm((c) => ({ ...c, graceMinutes: e.target.value }))}
              type="number"
              value={scheduleForm.graceMinutes}
            />
          </label>

          <div className="field">
            <span>Working days <b>*</b></span>
            <div className="day-chips" role="group" aria-label="Working days">
              {WORK_SCHEDULE_DEFAULTS.ALL_DAYS.map((day) => {
                const selected = scheduleForm.workDays.includes(day);
                return (
                  <button
                    aria-pressed={selected}
                    className={`day-chip ${selected ? "is-selected" : ""}`}
                    key={day}
                    onClick={() => toggleWorkDay(day)}
                    type="button"
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-actions">
            {editingId && (
              <button className="button button-secondary" onClick={resetScheduleForm} type="button">
                Cancel
              </button>
            )}
            <button className="button button-primary" disabled={savingSchedule} type="submit">
              {savingSchedule ? "Saving..." : editingId ? "Update schedule" : "Create schedule"}
            </button>
          </div>
        </form>

        <section className="panel list-panel">
          <div className="panel-heading">
            <div>
              <h2>Active Work Schedules</h2>
              <p>Shifts used to evaluate attendance punctuality and hours.</p>
            </div>
            <button
              className="button button-secondary button-sm"
              disabled={loading}
              onClick={loadData}
              type="button"
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="empty-state">Loading work schedules...</div>
          ) : schedules.length === 0 ? (
            <div className="empty-state">No active work schedules defined yet.</div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Shift Hours</th>
                    <th>Grace</th>
                    <th>Working Days</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {schedules.map((sched) => (
                    <tr key={sched.scheduleId}>
                      <td>{sched.name}</td>
                      <td>
                        {sched.startTime} – {sched.endTime}
                      </td>
                      <td>{sched.graceMinutes} min</td>
                      <td>{sched.workDays}</td>
                      <td>
                        <div className="action-group">
                          <button
                            className="button button-secondary button-sm"
                            onClick={() => startEdit(sched)}
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            className="button button-danger button-sm"
                            onClick={() => handleDeactivateSchedule(sched)}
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

      {/* Section: Effective-dated shift assignment form & table (TC-WS-FE03 / TC-WS-FE04) */}
      <div className="split-grid">
        <form className="form-card" onSubmit={handleAssign}>
          <div className="form-card-heading">
            <div>
              <h3>Assign Shift to Employee</h3>
              <p>Leave Effective To blank for an ongoing (open-ended) assignment.</p>
            </div>
          </div>

          <label className="field">
            <span>Employee ID <b>*</b></span>
            <input
              inputMode="numeric"
              min="1"
              onChange={(e) => setAssignForm((c) => ({ ...c, employeeId: e.target.value }))}
              placeholder="e.g. 12"
              required
              type="number"
              value={assignForm.employeeId}
            />
          </label>

          <label className="field">
            <span>Work schedule <b>*</b></span>
            <select
              onChange={(e) => setAssignForm((c) => ({ ...c, scheduleId: e.target.value }))}
              required
              value={assignForm.scheduleId}
            >
              <option value="">Select a schedule</option>
              {schedules.map((sched) => (
                <option key={sched.scheduleId} value={sched.scheduleId}>
                  {sched.name} ({sched.startTime} – {sched.endTime})
                </option>
              ))}
            </select>
          </label>

          <div className="field-row">
            <label className="field">
              <span>Effective from <b>*</b></span>
              <input
                onChange={(e) => setAssignForm((c) => ({ ...c, effectiveFrom: e.target.value }))}
                required
                type="date"
                value={assignForm.effectiveFrom}
              />
            </label>
            <label className="field">
              <span>Effective to</span>
              <input
                min={assignForm.effectiveFrom || undefined}
                onChange={(e) => setAssignForm((c) => ({ ...c, effectiveTo: e.target.value }))}
                type="date"
                value={assignForm.effectiveTo}
              />
            </label>
          </div>

          <div className="form-actions">
            <button
              className="button button-secondary"
              onClick={() => setAssignForm(EMPTY_ASSIGNMENT_FORM)}
              type="button"
            >
              Clear
            </button>
            <button className="button button-primary" disabled={savingAssignment} type="submit">
              {savingAssignment ? "Assigning..." : "Assign shift"}
            </button>
          </div>
        </form>

        <section className="panel list-panel">
          <div className="panel-heading">
            <div>
              <h2>Effective-Dated Assignments</h2>
              <p>Each employee can have only one applicable schedule per date.</p>
            </div>
          </div>

          {loading ? (
            <div className="empty-state">Loading assignments...</div>
          ) : assignments.length === 0 ? (
            <div className="empty-state">No shift assignments found.</div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Schedule</th>
                    <th>Effective Period</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((item) => (
                    <tr key={item.assignmentId}>
                      <td>{item.employee?.fullName || `#${item.employeeId}`}</td>
                      <td>
                        {item.schedule?.name ?? `#${item.scheduleId}`}
                        {item.schedule ? ` (${item.schedule.startTime}–${item.schedule.endTime})` : ""}
                      </td>
                      <td>
                        {formatDate(item.effectiveFrom)} →{" "}
                        {item.effectiveTo ? formatDate(item.effectiveTo) : "Ongoing"}
                      </td>
                      <td>
                        <button
                          className="button button-danger button-sm"
                          onClick={() => handleDeleteAssignment(item.assignmentId)}
                          type="button"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Section: Check single applicable shift on a target date (TC-WS-FE05) */}
      <section className="panel list-panel">
        <div className="panel-heading">
          <div>
            <h2>Check Effective Shift</h2>
            <p>Verify which single schedule applies to an employee on a specific UTC date.</p>
          </div>
        </div>

        <form className="inline-filters" onSubmit={handleEffectiveLookup}>
          <label className="field">
            <span>Employee ID</span>
            <input
              inputMode="numeric"
              min="1"
              onChange={(e) => setLookup((c) => ({ ...c, employeeId: e.target.value }))}
              placeholder="e.g. 12"
              required
              type="number"
              value={lookup.employeeId}
            />
          </label>
          <label className="field">
            <span>Date</span>
            <input
              onChange={(e) => setLookup((c) => ({ ...c, date: e.target.value }))}
              required
              type="date"
              value={lookup.date}
            />
          </label>
          <button className="button button-primary" disabled={lookingUp} type="submit">
            {lookingUp ? "Checking..." : "Check shift"}
          </button>
        </form>

        {effectiveResult !== undefined && (
          <div className="empty-state">
            {effectiveResult && effectiveResult.schedule ? (
              <strong>
                Applicable shift: {effectiveResult.schedule.name} (
                {effectiveResult.schedule.startTime} – {effectiveResult.schedule.endTime}, grace{" "}
                {effectiveResult.schedule.graceMinutes} min, days: {effectiveResult.schedule.workDays})
              </strong>
            ) : (
              "No schedule is assigned to this employee on that date."
            )}
          </div>
        )}
      </section>
    </div>
  );
}

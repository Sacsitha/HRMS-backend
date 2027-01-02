import { useCallback, useEffect, useRef, useState } from "react";
import { payrollApi } from "../api.js";

const formatMoney = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  const needsCents = Math.round(amount) !== amount;
  return `Rs. ${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: needsCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount)}`;
};

const formatMonth = (month) => {
  if (!month) return "";
  return new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
};

export default function PayrollWorkspace({ userContext, onNavigate }) {
  const [month, setMonth] = useState("");
  const [availableMonths, setAvailableMonths] = useState([]);
  const [payroll, setPayroll] = useState(null);
  const [loading, setLoading] = useState(true);
  const [validating, setValidating] = useState(false);
  const [pageError, setPageError] = useState("");
  const [validationMessage, setValidationMessage] = useState("");
  const [decision, setDecision] = useState(null);
  const [confirmation, setConfirmation] = useState(false);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [savingDecision, setSavingDecision] = useState(false);
  const loadRequestId = useRef(0);

  const permissions = userContext.permissions ?? [];
  const canValidate = permissions.includes("payroll:validate");
  const canApprove = permissions.includes("payroll:approve");
  const canReject = permissions.includes("payroll:reject");

  const loadPayroll = useCallback(async (selectedMonth) => {
    const requestId = loadRequestId.current + 1;
    loadRequestId.current = requestId;
    setPageError("");
    setLoading(true);
    try {
      const response = await payrollApi.getPayroll(selectedMonth || undefined);
      if (requestId === loadRequestId.current) {
        setPayroll(response.data);
        setMonth(response.data.month);
        setAvailableMonths(response.data.availableMonths ?? []);
      }
    } catch (requestError) {
      if (requestId === loadRequestId.current) setPageError(requestError.message);
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayroll("");
    return () => { loadRequestId.current += 1; };
  }, [loadPayroll]);

  async function handleValidate() {
    if (!month || !canValidate || validating) return;
    setValidationMessage("");
    setPageError("");
    setValidating(true);
    try {
      const response = await payrollApi.validatePayroll(month);
      setPayroll(response.data);
      setAvailableMonths(response.data.availableMonths ?? []);
      setValidationMessage("Validation complete. Payroll statuses were not changed.");
    } catch (requestError) {
      setPageError(requestError.message);
    } finally {
      setValidating(false);
    }
  }

  function openDecision(action, record) {
    setDecision({ action, record });
    setConfirmation(false);
    setNote("");
    setReason("");
    setDecisionError("");
  }

  async function submitDecision(event) {
    event.preventDefault();
    if (!decision || savingDecision) return;
    setDecisionError("");
    setSavingDecision(true);
    try {
      if (decision.action === "Approve") {
        await payrollApi.approvePayroll(decision.record.payrollRecordId, {
          ...(decision.record.validationFlags.length > 0 ? { confirmation, note: note.trim() } : {}),
          ...(decision.record.validationFlags.length === 0 && note.trim() ? { note: note.trim() } : {}),
        });
      } else {
        await payrollApi.rejectPayroll(decision.record.payrollRecordId, { reason: reason.trim() });
      }
      const completedAction = decision.action === "Approve" ? "approved" : "rejected";
      setDecision(null);
      setValidationMessage(`Payroll for ${decision.record.employeeName} was ${completedAction}.`);
      await loadPayroll(month);
    } catch (requestError) {
      setDecisionError(requestError.message);
    } finally {
      setSavingDecision(false);
    }
  }

  const records = payroll?.items ?? [];
  const approvalRequired = decision?.action === "Approve" && decision.record.validationFlags.length > 0;
  const canSubmitDecision = decision?.action === "Reject"
    ? reason.trim().length > 0
    : !approvalRequired || (confirmation && note.trim().length > 0);

  return (
    <div className="payroll-workspace">
      <header className="payroll-heading">
        <div>
          <div className="breadcrumbs">HRMS <span>/</span> Payroll</div>
          <h1>Payroll Management</h1>
          <p className="page-description">Validate and approve monthly payroll</p>
        </div>
        <div className="payroll-controls">
          <button
            className="button button-secondary"
            onClick={() => onNavigate("my-payslip")}
            type="button"
          >
            My Payslip
          </button>
          <label className="period-picker">
            <span>Payroll month</span>
            <select
              aria-label="Payroll month"
              disabled={loading || validating || availableMonths.length === 0}
              onChange={(event) => loadPayroll(event.target.value)}
              value={month}
            >
              {availableMonths.map((availableMonth) => (
                <option key={availableMonth} value={availableMonth}>{formatMonth(availableMonth)}</option>
              ))}
            </select>
          </label>
          {canValidate && (
            <button
              className="button button-primary payroll-validate-button"
              disabled={!payroll || records.length === 0 || loading || validating}
              onClick={handleValidate}
              type="button"
            >
              {validating ? "Validating…" : "Validate Payroll"}
            </button>
          )}
        </div>
      </header>

      {validationMessage && <p className="payroll-message" role="status">{validationMessage}</p>}
      {payroll?.hasSampleData && (
        <div className="payroll-sample-banner" role="note">
          <strong>Sample data</strong>
          <span>Fictional payroll records for demonstration only.</span>
        </div>
      )}

      {loading ? (
        <section aria-live="polite" className="performance-loading panel">Loading payroll records…</section>
      ) : pageError ? (
        <section className="payroll-error panel">
          <h2>Unable to load payroll</h2>
          <p role="alert">{pageError}</p>
          <button className="button button-secondary" onClick={() => loadPayroll(month)} type="button">Retry</button>
        </section>
      ) : (
        <>
          <section aria-label="Payroll summary" className="performance-stats payroll-stats">
            <article className="stat-card">
              <span>Total Payroll</span>
              <strong>{formatMoney(payroll?.summary.totalPayroll ?? "0")}</strong>
              <small>{formatMonth(month)}</small>
            </article>
            <article className="stat-card">
              <span>Employees Processed</span>
              <strong>{payroll?.summary.employeesProcessed ?? 0}</strong>
              <small>{formatMonth(month)}</small>
            </article>
            <article className="stat-card stat-card-pending">
              <span>Flagged records</span>
              <strong>{payroll?.summary.flaggedRecords ?? 0}</strong>
              <small>Rule-based payroll checks</small>
            </article>
          </section>

          <section aria-labelledby="payroll-table-title" className="panel payroll-table-panel">
            <div className="performance-panel-heading">
              <div>
                <h2 id="payroll-table-title">Monthly payroll</h2>
                <p>Review validation flags before approving or rejecting pending records.</p>
              </div>
              <span className="period-tag">{formatMonth(month)}</span>
            </div>

            {records.length === 0 ? (
              <div className="payroll-empty" role="status">
                <strong>No payroll records for {formatMonth(month)}.</strong>
                <span>Choose another month or load payroll records into the database.</span>
              </div>
            ) : (
              <div className="performance-table-scroll payroll-table-scroll">
                <table className="performance-table payroll-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Month</th>
                      <th>Basic</th>
                      <th>Allowances</th>
                      <th>Deductions</th>
                      <th>Net Pay</th>
                      <th>Validation</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((record) => {
                      const flags = record.validationFlags ?? [];
                      const isOwnPayroll = userContext.employeeId === record.employeeId;
                      const canDecide = record.status === "Pending" && !isOwnPayroll && userContext.employeeId;
                      return (
                        <tr
                          className={flags.length > 0 ? "payroll-flagged-row" : ""}
                          key={record.payrollRecordId}
                        >
                          <td>
                            <span className="employee-name">{record.employeeName}</span>
                            {record.isSample && <span className="payroll-sample-tag">Sample</span>}
                          </td>
                          <td>{formatMonth(record.payrollMonth)}</td>
                          <td>{formatMoney(record.basic)}</td>
                          <td>{formatMoney(record.allowances)}</td>
                          <td>{formatMoney(record.deductions)}</td>
                          <td className="payroll-net-pay">{formatMoney(record.netPay)}</td>
                          <td>
                            {!record.validatedAt ? (
                              <span className="payroll-check-badge is-unchecked">Not checked</span>
                            ) : flags.length > 0 ? (
                              <div className="payroll-check-flag">
                                <span className="payroll-check-badge is-flagged">⚠ Flagged</span>
                                <ul>
                                  {flags.map((flag, index) => (
                                    <li key={`${flag.code}-${index}`}>{flag.reason}</li>
                                  ))}
                                </ul>
                              </div>
                            ) : <span className="payroll-check-badge is-normal">Normal</span>}
                          </td>
                          <td>
                            <span className={`payroll-status status-${record.status.toLowerCase()}`}>
                              {record.status}
                            </span>
                          </td>
                          <td className="payroll-action-cell">
                            {record.status !== "Pending" ? (
                              <span className="payroll-action-done">—</span>
                            ) : isOwnPayroll ? (
                              <span className="payroll-self-note">Your payroll; decisions disabled</span>
                            ) : !userContext.employeeId && (canApprove || canReject) ? (
                              <span className="payroll-self-note">Employee profile required</span>
                            ) : !record.validatedAt && (canApprove || canReject) ? (
                              <span className="payroll-self-note">Validate before action</span>
                            ) : canDecide && (canApprove || canReject) ? (
                              <div className="payroll-row-actions">
                                {canApprove && (
                                  <button
                                    className="button button-primary payroll-action-button"
                                    onClick={() => openDecision("Approve", record)}
                                    type="button"
                                  >
                                    Approve
                                  </button>
                                )}
                                {canReject && (
                                  <button
                                    className="button button-danger payroll-action-button"
                                    onClick={() => openDecision("Reject", record)}
                                    type="button"
                                  >
                                    Reject
                                  </button>
                                )}
                              </div>
                            ) : <span className="payroll-action-done">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {decision && (
        <div className="review-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !savingDecision) setDecision(null);
        }}>
          <section aria-labelledby="payroll-decision-title" aria-modal="true" className="review-modal payroll-decision-modal" role="dialog">
            <div className="review-modal-heading">
              <div>
                <span className="eyebrow">{formatMonth(decision.record.payrollMonth)} PAYROLL</span>
                <h2 id="payroll-decision-title">{decision.action} payroll</h2>
                <p>{decision.record.employeeName} · {formatMoney(decision.record.netPay)}</p>
              </div>
              <button
                aria-label="Close payroll decision"
                className="modal-close"
                disabled={savingDecision}
                onClick={() => setDecision(null)}
                type="button"
              >
                ×
              </button>
            </div>
            {decision.action === "Approve" && approvalRequired && (
              <div className="payroll-modal-flags">
                <strong>This record has validation flags.</strong>
                <ul>
                  {decision.record.validationFlags.map((flag, index) => (
                    <li key={`${flag.code}-${index}`}>{flag.reason}</li>
                  ))}
                </ul>
              </div>
            )}
            <form onSubmit={submitDecision}>
              {decision.action === "Reject" ? (
                <label className="field comments-field">
                  <span>Rejection reason <b>*</b></span>
                  <textarea
                    maxLength={2000}
                    onChange={(event) => setReason(event.target.value)}
                    required
                    rows="4"
                    value={reason}
                  />
                </label>
              ) : (
                <>
                  {approvalRequired && (
                    <label className="payroll-confirmation">
                      <input
                        checked={confirmation}
                        onChange={(event) => setConfirmation(event.target.checked)}
                        type="checkbox"
                      />
                      <span>I reviewed these flags and confirm this approval.</span>
                    </label>
                  )}
                  <label className="field comments-field">
                    <span>{approvalRequired ? "Approval note" : "Note (optional)"}{approvalRequired && <b> *</b>}</span>
                    <textarea
                      maxLength={2000}
                      onChange={(event) => setNote(event.target.value)}
                      required={approvalRequired}
                      rows="4"
                      value={note}
                    />
                  </label>
                </>
              )}
              {decisionError && <p className="form-error" role="alert">{decisionError}</p>}
              <div className="review-modal-actions">
                <button
                  className="button button-secondary"
                  disabled={savingDecision}
                  onClick={() => setDecision(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className={`button ${decision.action === "Approve" ? "button-primary" : "button-danger"}`}
                  disabled={savingDecision || !canSubmitDecision}
                  type="submit"
                >
                  {savingDecision ? "Saving…" : decision.action}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

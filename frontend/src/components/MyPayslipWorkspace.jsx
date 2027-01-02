import { useCallback, useEffect, useRef, useState } from "react";
import { payrollApi } from "../api.js";

const formatMoney = (value) => {
  if (value === null || value === undefined || value === "") return "—";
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

export default function MyPayslipWorkspace() {
  const [month, setMonth] = useState("");
  const [availableMonths, setAvailableMonths] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [downloadingMonth, setDownloadingMonth] = useState("");
  const loadRequestId = useRef(0);
  const payslip = history.find((record) => record.payrollMonth === month) ?? null;

  const loadPayslips = useCallback(async () => {
    const requestId = loadRequestId.current + 1;
    loadRequestId.current = requestId;
    setPageError("");
    setLoading(true);
    try {
      const response = await payrollApi.getMyPayslip();
      if (requestId === loadRequestId.current) {
        setHistory(response.data.history ?? []);
        setMonth(response.data.month ?? "");
        setAvailableMonths(response.data.availableMonths ?? []);
      }
    } catch (requestError) {
      if (requestId === loadRequestId.current) setPageError(requestError.message);
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayslips();
    return () => { loadRequestId.current += 1; };
  }, [loadPayslips]);

  async function downloadPayslip(selectedMonth) {
    setDownloadError("");
    setDownloadingMonth(selectedMonth);
    try {
      const file = await payrollApi.downloadMyPayslip(selectedMonth);
      const objectUrl = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `payslip-${selectedMonth}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (requestError) {
      setDownloadError(requestError.message);
    } finally {
      setDownloadingMonth("");
    }
  }

  return (
    <div className="payslip-workspace">
      <header className="payslip-page-heading">
        <div>
          <div className="breadcrumbs">HRMS <span>/</span> Payroll</div>
          <h1>My Payslip</h1>
          <p className="page-description">Review your monthly salary breakdown</p>
        </div>
        <label className="period-picker payslip-period-picker">
          <span>Payslip month</span>
          <select
            aria-label="Payslip month"
            disabled={loading || availableMonths.length === 0}
            onChange={(event) => setMonth(event.target.value)}
            value={month}
          >
            {availableMonths.map((availableMonth) => (
              <option key={availableMonth} value={availableMonth}>{formatMonth(availableMonth)}</option>
            ))}
          </select>
        </label>
      </header>

      {downloadError && <p className="form-error" role="alert">{downloadError}</p>}

      {loading ? (
        <section aria-live="polite" className="performance-loading panel">Loading your approved payslips…</section>
      ) : pageError ? (
        <section className="payslip-empty panel">
          <h2>Unable to load your payslips</h2>
          <p role="alert">{pageError}</p>
          <button className="button button-secondary" onClick={loadPayslips} type="button">Retry</button>
        </section>
      ) : history.length === 0 ? (
        <section className="payslip-empty panel" role="status">
          <h2>No approved payslips yet</h2>
          <p>Approved monthly payslips will appear here.</p>
        </section>
      ) : (
        <>
          {payslip ? (
            <section aria-labelledby="selected-payslip-title" className="panel payslip-card">
              <div className="payslip-card-heading">
                <div>
                  <h2 id="selected-payslip-title">{formatMonth(payslip.payrollMonth)} Payslip</h2>
                  <p>Monthly salary statement</p>
                </div>
                <span className="payroll-status status-approved">Approved</span>
              </div>

              <div className="payslip-net-pay">
                <span>Net Pay</span>
                <strong>{formatMoney(payslip.netPay)}</strong>
              </div>

              <div className="payslip-breakdown">
                <section aria-labelledby="payslip-earnings-title" className="payslip-breakdown-section">
                  <h3 id="payslip-earnings-title">Earnings</h3>
                  <dl>
                    <div><dt>Basic Salary</dt><dd>{formatMoney(payslip.basic)}</dd></div>
                    <div><dt>Transport Allowance</dt><dd>{formatMoney(payslip.transportAllowance)}</dd></div>
                    <div><dt>Bonus</dt><dd>{formatMoney(payslip.bonus)}</dd></div>
                    <div className="payslip-total-row"><dt>Gross Earnings</dt><dd>{formatMoney(payslip.grossEarnings)}</dd></div>
                  </dl>
                </section>
                <section aria-labelledby="payslip-deductions-title" className="payslip-breakdown-section">
                  <h3 id="payslip-deductions-title">Deductions</h3>
                  <dl>
                    <div><dt>EPF (8%)</dt><dd>{formatMoney(payslip.epfDeduction)}</dd></div>
                    <div><dt>Tax</dt><dd>{formatMoney(payslip.taxDeduction)}</dd></div>
                    <div><dt>Other</dt><dd>{formatMoney(payslip.otherDeductions)}</dd></div>
                    <div className="payslip-total-row"><dt>Total Deductions</dt><dd>{formatMoney(payslip.totalDeductions)}</dd></div>
                  </dl>
                </section>
              </div>

              <p className="payslip-equation">
                Gross Earnings - Total Deductions = Net Pay
                <strong>{formatMoney(payslip.grossEarnings)} - {formatMoney(payslip.totalDeductions)} = {formatMoney(payslip.netPay)}</strong>
              </p>
            </section>
          ) : (
            <section className="payslip-empty panel" role="status">
              <h2>No approved payslip for {formatMonth(month)}</h2>
              <p>Select a month with an approved payslip to see its salary breakdown.</p>
            </section>
          )}

          <section aria-labelledby="payslip-history-title" className="panel payslip-history-panel">
            <div className="payslip-history-heading">
              <div>
                <h2 id="payslip-history-title">Salary History</h2>
                <p>Approved monthly payslips</p>
              </div>
            </div>
            <div className="payslip-history-scroll">
              <table className="performance-table payslip-history-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Basic</th>
                    <th>Deductions</th>
                    <th>Net Pay</th>
                    <th>Status</th>
                    <th>Download</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((record) => (
                    <tr
                      className={month === record.payrollMonth ? "payslip-history-row-selected" : ""}
                      key={record.payrollRecordId}
                      onClick={(event) => {
                        if (!event.target.closest("button")) setMonth(record.payrollMonth);
                      }}
                    >
                      <td>
                        <button
                          aria-pressed={month === record.payrollMonth}
                          className="payslip-history-month-button"
                          onClick={() => setMonth(record.payrollMonth)}
                          type="button"
                        >
                          {formatMonth(record.payrollMonth)}
                        </button>
                      </td>
                      <td>{formatMoney(record.basic)}</td>
                      <td>{formatMoney(record.totalDeductions)}</td>
                      <td className="payslip-history-net">{formatMoney(record.netPay)}</td>
                      <td><span className="payroll-status status-approved">Approved</span></td>
                      <td>
                        <button
                          className="button button-secondary payslip-row-download"
                          disabled={Boolean(downloadingMonth)}
                          onClick={() => downloadPayslip(record.payrollMonth)}
                          type="button"
                        >
                          {downloadingMonth === record.payrollMonth ? "Preparing…" : "Download"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="payslip-download-footer">
            <button
              className="button button-primary payslip-download-button"
              disabled={!payslip || Boolean(downloadingMonth)}
              onClick={() => payslip && downloadPayslip(month)}
              type="button"
            >
              {downloadingMonth === month ? "Preparing PDF…" : "Download Payslip"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";

const currentDate = new Date();

export default function AttendanceWorkspace() {
  const [month, setMonth] = useState(String(currentDate.getMonth() + 1));
  const [year, setYear] = useState(String(currentDate.getFullYear()));
  const [records, setRecords] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ month, year });
    setLoading(true);
    setError("");
    apiRequest(`/api/v1/attendance/my?${query}`, { signal: controller.signal })
      .then((response) => {
        if (!Array.isArray(response?.data)) {
          throw new Error("The HRMS API returned an unexpected attendance response.");
        }
        setRecords(response.data);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setError(requestError.message || "Unable to load attendance.");
          setRecords([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [month, year, retry]);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="breadcrumbs">Employee <span>/</span> Attendance</div>
          <h1>Attendance</h1>
          <p className="page-description">Your attendance records from the HRMS API.</p>
        </div>
      </div>
      {error && (
        <div className="api-page-error" role="alert">
          {error}{" "}
          <button className="text-button" onClick={() => setRetry((attempt) => attempt + 1)} type="button">
            Retry
          </button>
        </div>
      )}
      <section aria-label="Attendance records" className="panel list-panel">
        <div className="table-tools">
          <label className="filter-field">
            <span>Month</span>
            <select onChange={(event) => setMonth(event.target.value)} value={month}>
              {Array.from({ length: 12 }, (_, index) => (
                <option key={index + 1} value={index + 1}>
                  {new Date(2000, index, 1).toLocaleString("en", { month: "long" })}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>Year</span>
            <input
              max="9999"
              min="2000"
              onChange={(event) => setYear(event.target.value)}
              required
              type="number"
              value={year}
            />
          </label>
          <span className="result-summary">
            {loading ? "Loading attendance…" : `${records.length} records`}
          </span>
        </div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Date</th><th>Check in</th><th>Check out</th><th>Hours</th><th>Status</th></tr></thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td>{typeof record.date === "string" ? record.date.slice(0, 10) : "—"}</td>
                  <td>{record.checkIn ? new Date(record.checkIn).toLocaleTimeString() : "—"}</td>
                  <td>{record.checkOut ? new Date(record.checkOut).toLocaleTimeString() : "—"}</td>
                  <td>{record.hoursWorked ?? "—"}</td>
                  <td>{record.status}</td>
                </tr>
              ))}
              {!loading && !error && !records.length && (
                <tr><td className="empty-state" colSpan="5">No attendance records for this period.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <p className="page-footnote">
        Check-in and check-out actions are not available for employees in the current API.
      </p>
    </>
  );
}

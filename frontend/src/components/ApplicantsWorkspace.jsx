import { useMemo, useState } from "react";

const applicationStatuses = [
  "Submitted",
  "Screening",
  "Shortlisted",
  "Interview",
  "Rejected",
  "Selected",
];

function formatAppliedDate(date) {
  if (!date) return "—";
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

export default function ApplicantsWorkspace({
  applications,
  error,
  isLoading,
  onAddApplicant,
  onBack,
  onRetry,
  onUpdateStatus,
  vacancy,
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [formError, setFormError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const filteredApplications = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return applications.filter((application) => {
      const matchesQuery = !query
        || application.name.toLowerCase().includes(query)
        || application.email.toLowerCase().includes(query);
      const matchesStatus = statusFilter === "All statuses" || application.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [applications, searchTerm, statusFilter]);
  const shortlistedCount = applications.filter((application) => application.status === "Shortlisted").length;

  async function handleAddApplicant(event) {
    event.preventDefault();
    setFormError("");
    setIsSubmitting(true);
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      await onAddApplicant({
        fullName: String(values.get("fullName") ?? "").trim(),
        email: String(values.get("email") ?? "").trim(),
        phone: String(values.get("phone") ?? "").trim() || null,
      });
      form.reset();
      setIsAdding(false);
    } catch (submitError) {
      setFormError(submitError.message || "Unable to add applicant.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleStatusChange(applicationId, status) {
    setStatusError("");
    setUpdatingId(applicationId);
    try {
      await onUpdateStatus(applicationId, status);
    } catch (updateError) {
      setStatusError(updateError.message || "Unable to update application status.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <>
      <div className="applicants-page-heading">
        <button aria-label="Back to Recruitment" className="interview-back-button" onClick={onBack} type="button">
          <span aria-hidden="true">←</span>
        </button>
        <div className="applicants-page-title">
          <p className="interview-breadcrumb"><button onClick={onBack} type="button">Recruitment</button><span>/</span> Applicants</p>
          <h1>Applicants</h1>
          <p className="page-description"><strong>{vacancy.title}</strong><span aria-hidden="true">·</span>{vacancy.department}</p>
        </div>
        <button
          className="button button-primary heading-action"
          onClick={() => {
            setFormError("");
            setIsAdding((current) => !current);
          }}
          type="button"
        >
          {isAdding ? "Cancel" : "Add Applicant"}
        </button>
      </div>

      {error && (
        <div className="api-inline-error" role="alert">
          <span>{error}</span>
          <button className="button button-secondary" onClick={onRetry} type="button">Retry</button>
        </div>
      )}
      {statusError && <p className="form-error" role="alert">{statusError}</p>}

      {isAdding && (
        <form className="applicants-add-form panel" onSubmit={handleAddApplicant}>
          <h2>Add applicant</h2>
          <div className="applicants-add-fields">
            <label className="field">
              <span>Full name <b>*</b></span>
              <input autoComplete="name" maxLength={150} name="fullName" required />
            </label>
            <label className="field">
              <span>Email address <b>*</b></span>
              <input autoComplete="email" maxLength={150} name="email" required type="email" />
            </label>
            <label className="field">
              <span>Phone</span>
              <input autoComplete="tel" maxLength={20} name="phone" type="tel" />
            </label>
          </div>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button className="button button-primary" disabled={isSubmitting} type="submit">
            {isSubmitting ? "Adding..." : "Save Applicant"}
          </button>
        </form>
      )}

      <section aria-label={`Applicant summary for ${vacancy.title}`} className="applicants-summary-grid">
        <article className="applicants-summary-card">
          <span className="applicants-summary-label">Total applications</span>
          <strong>{applications.length}</strong>
          <span className="applicants-summary-caption">For this vacancy</span>
        </article>
        <article className="applicants-summary-card">
          <span className="applicants-summary-label">Submitted</span>
          <strong>{applications.filter((application) => application.status === "Submitted").length}</strong>
          <span className="applicants-summary-caption">Awaiting review</span>
        </article>
        <article className="applicants-summary-card">
          <span className="applicants-summary-label">Shortlisted</span>
          <strong>{shortlistedCount}</strong>
          <span className="applicants-summary-caption">Current applications</span>
        </article>
        <article className="applicants-summary-card">
          <span className="applicants-summary-label">Selected</span>
          <strong>{applications.filter((application) => application.status === "Selected").length}</strong>
          <span className="applicants-summary-caption">Current applications</span>
        </article>
      </section>

      <section aria-label={`Applicants for ${vacancy.title}`} className="applicants-panel">
        <div className="applicants-panel-heading">
          <div className="applicants-panel-title">
            <h2>Candidate applications</h2>
            <p>Review and manage candidate application statuses.</p>
          </div>
          <span className="applicants-record-count">
            {filteredApplications.length} of {applications.length} applications
          </span>
        </div>
        <div className="applicants-toolbar">
          <label className="applicants-search">
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4" />
            </svg>
            <span className="sr-only">Search applicants</span>
            <input
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search by name or email"
              type="search"
              value={searchTerm}
            />
          </label>
          <label className="applicants-status-filter">
            <span className="sr-only">Filter by status</span>
            <select onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
              <option>All statuses</option>
              {applicationStatuses.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
        </div>
        {isLoading ? (
          <p aria-live="polite" className="applicants-empty-state">Loading applications...</p>
        ) : filteredApplications.length ? (
          <div className="applicants-table-scroll">
            <table className="applicants-table">
              <thead>
                <tr>
                  <th>Candidate</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Applied Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredApplications.map((application) => (
                  <tr key={application.id}>
                    <td className="applicant-name-cell">
                      <span aria-hidden="true" className="applicant-avatar">
                        {application.name.split(" ").map((part) => part[0]).join("")}
                      </span>
                      <span className="applicant-identity">
                        <strong>{application.name}</strong>
                        <small>Candidate</small>
                      </span>
                    </td>
                    <td>{application.email}</td>
                    <td>{application.phone || "—"}</td>
                    <td>{formatAppliedDate(application.appliedDate)}</td>
                    <td>
                      <select
                        aria-label={`Status for ${application.name}`}
                        className={`applicant-status-select ${application.status.toLowerCase()}`}
                        disabled={updatingId === application.id}
                        onChange={(event) => handleStatusChange(application.id, event.target.value)}
                        value={application.status}
                      >
                        {applicationStatuses.map((status) => <option key={status}>{status}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="applicants-empty-state">
            <strong>{applications.length ? "No matching applicants" : "No applicants yet"}</strong>
            <p>{applications.length ? "Try a different name, email, or status filter." : "Add an applicant to get started."}</p>
          </div>
        )}
      </section>
    </>
  );
}

import { useMemo, useState } from "react";

function formatAppliedDate(date) {
  if (!date) return "—";
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function AnalysisDialog({ applicant, applicants, onClose, vacancy }) {
  const isOverview = !applicant;
  const averageScore = applicants.length
    ? Math.round(applicants.reduce((total, item) => total + item.aiScore, 0) / applicants.length)
    : 0;

  return (
    <section
      aria-labelledby="applicant-analysis-title"
      aria-modal="true"
      className="recruitment-dialog applicant-analysis-dialog"
      role="dialog"
    >
      <div className="recruitment-dialog-heading">
        <div>
          <p className="recruitment-eyebrow">AI-ASSISTED SCREENING · PREVIEW</p>
          <h2 id="applicant-analysis-title">{isOverview ? "Screening overview" : applicant.name}</h2>
          <p className="page-description">{vacancy.title} · {vacancy.department}</p>
        </div>
        <button aria-label="Close AI analysis" className="recruitment-dialog-close" onClick={onClose} type="button">×</button>
      </div>
      {isOverview ? (
        <div className="applicant-analysis-overview">
          <div>
            <strong>{applicants.length}</strong>
            <span>profiles in this preview</span>
          </div>
          <div>
            <strong>{averageScore}%</strong>
            <span>average match score</span>
          </div>
          <p>Match scores are an assistive screening signal based on preview data. Review each candidate’s application and qualifications before making hiring decisions.</p>
        </div>
      ) : (
        <div className="applicant-analysis-detail">
          <div className="applicant-analysis-score">{applicant.aiScore}<span>%</span></div>
          <div>
            <strong>Role match score</strong>
            <p>{applicant.aiSummary || "This sample score summarizes the candidate’s fit for the vacancy. Review the full application before making a decision."}</p>
          </div>
          <p className="applicant-analysis-disclaimer">Preview analysis is for decision support only. Hiring decisions should be based on a complete, human-led review.</p>
        </div>
      )}
      <div className="form-actions">
        <button className="button button-secondary" onClick={onClose} type="button">Close</button>
      </div>
    </section>
  );
}

export default function ApplicantsWorkspace({ onBack, onPostVacancy, vacancy }) {
  const [analysis, setAnalysis] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const applicants = vacancy.applicants ?? [];
  const sortedApplicants = useMemo(
    () => [...applicants].sort((left, right) => right.aiScore - left.aiScore),
    [applicants],
  );
  const filteredApplicants = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return sortedApplicants.filter((applicant) => {
      const matchesQuery = !query
        || applicant.name.toLowerCase().includes(query)
        || applicant.email.toLowerCase().includes(query);
      const matchesStatus = statusFilter === "All statuses" || applicant.stage === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [searchTerm, sortedApplicants, statusFilter]);
  const averageScore = applicants.length
    ? Math.round(applicants.reduce((total, item) => total + item.aiScore, 0) / applicants.length)
    : 0;
  const shortlistedCount = applicants.filter((applicant) => applicant.stage === "Shortlisted").length;
  const statusOptions = [...new Set(applicants.map((applicant) => applicant.stage))];

  return (
    <>
      <div className="applicants-page-heading">
        <button aria-label="Back to Recruitment" className="interview-back-button" onClick={onBack} type="button">
          <span aria-hidden="true">←</span>
        </button>
        <div className="applicants-page-title">
          <p className="interview-breadcrumb"><button onClick={onBack} type="button">Recruitment</button><span>/</span> Applicants</p>
          <div className="applicants-title-row">
            <h1>Applicants</h1>
            <span className="applicants-preview-badge">Preview data</span>
          </div>
          <p className="page-description"><strong>{vacancy.title}</strong><span aria-hidden="true">·</span>{vacancy.department}</p>
        </div>
        <div className="applicants-heading-actions">
          <button className="button button-secondary applicant-overview-button" disabled={!applicants.length} onClick={() => setAnalysis({ type: "overview" })} type="button">
            Screening overview
          </button>
          <button className="button button-primary heading-action" onClick={onPostVacancy} type="button">
            <span aria-hidden="true">+</span> Post new vacancy
          </button>
        </div>
      </div>

      <section aria-label={`Applicant summary for ${vacancy.title}`} className="applicants-summary-grid">
        <article className="applicants-summary-card">
          <span className="applicants-summary-label">Total applications</span>
          <strong>{vacancy.applications ?? applicants.length}</strong>
          <span className="applicants-summary-caption">For this vacancy</span>
        </article>
        <article className="applicants-summary-card">
          <span className="applicants-summary-label">Profiles shown</span>
          <strong>{applicants.length}</strong>
          <span className="applicants-summary-caption">Sample candidate records</span>
        </article>
        <article className="applicants-summary-card">
          <span className="applicants-summary-label">Shortlisted</span>
          <strong>{shortlistedCount}</strong>
          <span className="applicants-summary-caption">Among sample records</span>
        </article>
        <article className="applicants-summary-card">
          <span className="applicants-summary-label">Average match score</span>
          <strong>{averageScore}%</strong>
          <span className="applicants-summary-caption">Among sample records</span>
        </article>
      </section>

      <section aria-label={`Applicants for ${vacancy.title}`} className="applicants-panel">
        <div className="applicants-panel-heading">
          <div className="applicants-panel-title">
            <h2>Candidate applications</h2>
            <p>Review and manage candidates for this vacancy.</p>
          </div>
          <span className="applicants-record-count">{filteredApplicants.length} of {applicants.length} profiles</span>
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
              {statusOptions.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
        </div>
        {filteredApplicants.length ? (
          <>
            <div className="applicants-table-scroll">
              <table className="applicants-table">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Email</th>
                    <th>Applied Date</th>
                    <th>Match Score</th>
                    <th>Status</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApplicants.map((applicant) => (
                    <tr key={applicant.email}>
                      <td className="applicant-name-cell">
                        <span aria-hidden="true" className="applicant-avatar">
                          {applicant.name.split(" ").map((part) => part[0]).join("")}
                        </span>
                        <span className="applicant-identity">
                          <strong>{applicant.name}</strong>
                          <small>Candidate</small>
                        </span>
                      </td>
                      <td>{applicant.email}</td>
                      <td>{formatAppliedDate(applicant.appliedDate)}</td>
                      <td>
                        <span className="applicant-score">{applicant.aiScore}%</span>
                        <span className="applicant-score-caption">match</span>
                      </td>
                      <td><span className={`applicant-status ${applicant.stage.toLowerCase().replaceAll(" ", "-")}`}>{applicant.stage}</span></td>
                      <td>
                        <button className="applicant-analysis-link" onClick={() => setAnalysis({ applicant })} type="button">
                          View analysis <span aria-hidden="true">→</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="applicants-sample-note">
              Showing preview candidate records. Match scores are assistive only and should not replace a complete human review.
            </p>
          </>
        ) : (
          <div className="applicants-empty-state">
            <span aria-hidden="true" className="applicants-empty-icon">
              <svg viewBox="0 0 20 20">
                <circle cx="8.5" cy="8.5" r="5.5" />
                <path d="m13 13 4 4" />
              </svg>
            </span>
            <strong>{applicants.length ? "No matching applicants" : "No applicants yet"}</strong>
            <p>{applicants.length ? "Try a different name, email, or status filter." : "Applications for this vacancy will appear here once candidates apply."}</p>
            {applicants.length > 0 && (
              <button className="applicant-analysis-link" onClick={() => {
                setSearchTerm("");
                setStatusFilter("All statuses");
              }} type="button">
                Clear filters
              </button>
            )}
          </div>
        )}
      </section>

      {analysis && (
        <div className="recruitment-dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setAnalysis(null);
        }}>
          <AnalysisDialog
            applicant={analysis.applicant}
            applicants={applicants}
            onClose={() => setAnalysis(null)}
            vacancy={vacancy}
          />
        </div>
      )}
    </>
  );
}

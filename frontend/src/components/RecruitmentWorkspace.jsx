function formatPostedDate(date) {
  if (!date) return "Not published";
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

export default function RecruitmentWorkspace({
  error,
  isLoading,
  onOpenInterviews,
  onDeleteVacancy,
  onEditVacancy,
  onPostVacancy,
  onRetry,
  onViewApplicants,
  successMessage,
  vacancies,
}) {
  return (
    <>
      <div className="page-heading recruitment-heading">
        <div>
          <h1>Recruitment</h1>
          <p className="page-description">Manage vacancies and applications</p>
        </div>
        <button className="button button-primary heading-action" onClick={onPostVacancy} type="button">
          <span aria-hidden="true">+</span> Post New Vacancy
        </button>
        <button
          className="button button-secondary recruitment-interviews-button"
          onClick={onOpenInterviews}
          type="button"
        >
          Interviews
        </button>
      </div>

      {successMessage && <p className="notice notice-success" role="status">{successMessage}</p>}
      {error && (
        <div className="api-inline-error" role="alert">
          <span>{error}</span>
          <button className="button button-secondary" onClick={onRetry} type="button">Retry</button>
        </div>
      )}
      {isLoading ? (
        <p aria-live="polite" className="vacancy-empty">Loading vacancies...</p>
      ) : (
        <section aria-label="Vacancies" className="vacancy-grid">
          {vacancies.map((vacancy) => (
            <article className="vacancy-card" key={vacancy.id}>
              <div className="vacancy-title-row">
                <div>
                  <h2>{vacancy.title}</h2>
                  <p className="vacancy-department">
                    {vacancy.department}{vacancy.position ? ` · ${vacancy.position}` : ""}
                  </p>
                </div>
                <span className={`vacancy-status ${vacancy.status.toLowerCase()}`}>{vacancy.status}</span>
              </div>
              <p className="vacancy-date">Posted {formatPostedDate(vacancy.postedDate)}</p>
              <p className="vacancy-applications">
                {vacancy.applications} {vacancy.applications === 1 ? "Application" : "Applications"}
              </p>
              <div className="vacancy-actions">
                <button
                  className="vacancy-applicants-button"
                  onClick={() => onViewApplicants(vacancy)}
                  type="button"
                >
                  View Applicants
                </button>
                <button className="button button-secondary" onClick={() => onEditVacancy(vacancy)} type="button">
                  Edit
                </button>
                <button className="button button-secondary" onClick={() => onDeleteVacancy(vacancy)} type="button">
                  Delete
                </button>
              </div>
            </article>
          ))}
          {vacancies.length === 0 && (
            <p className="vacancy-empty">No vacancies yet. Post your first vacancy to get started.</p>
          )}
        </section>
      )}
    </>
  );
}

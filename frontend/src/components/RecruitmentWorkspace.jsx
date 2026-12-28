import { useEffect, useState } from "react";

function formatPostedDate(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function getLocalDate() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

function VacancyDialog({ onClose, onCreate }) {
  const [error, setError] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title")).trim();
    const department = String(formData.get("department")).trim();

    if (!title || !department) {
      setError("Enter a job title and department.");
      return;
    }

    onCreate({
      title,
      department,
      postedDate: getLocalDate(),
      applications: 0,
      status: "Open",
      applicants: [],
    });
    onClose();
  }

  return (
    <form
      aria-labelledby="recruitment-dialog-title"
      aria-modal="true"
      className="recruitment-dialog"
      onSubmit={handleSubmit}
      role="dialog"
    >
      <div className="recruitment-dialog-heading">
        <div>
          <p className="recruitment-eyebrow">RECRUITMENT</p>
          <h2 id="recruitment-dialog-title">Post a new vacancy</h2>
        </div>
        <button aria-label="Close dialog" className="recruitment-dialog-close" onClick={onClose} type="button">×</button>
      </div>
      <label className="field">
        <span>Job title <b>*</b></span>
        <input autoFocus maxLength={100} name="title" placeholder="e.g. Product Designer" required />
      </label>
      <label className="field">
        <span>Department <b>*</b></span>
        <input maxLength={100} name="department" placeholder="e.g. Product & Design" required />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
        <button className="button button-primary" type="submit">Post vacancy</button>
      </div>
    </form>
  );
}

function ApplicantsDialog({ vacancy, onClose }) {
  return (
    <section
      aria-labelledby="recruitment-dialog-title"
      aria-modal="true"
      className="recruitment-dialog applicants-dialog"
      role="dialog"
    >
      <div className="recruitment-dialog-heading">
        <div>
          <p className="recruitment-eyebrow">SAMPLE APPLICANTS</p>
          <h2 id="recruitment-dialog-title">{vacancy.title}</h2>
          <p className="page-description">{vacancy.applications} applications · {vacancy.department}</p>
        </div>
        <button aria-label="Close dialog" className="recruitment-dialog-close" onClick={onClose} type="button">×</button>
      </div>
      {vacancy.applicants.length ? (
        <>
          <ul className="applicant-list">
            {vacancy.applicants.map((applicant) => (
              <li key={applicant.email}>
                <span aria-hidden="true" className="applicant-avatar">{applicant.name.split(" ").map((part) => part[0]).join("")}</span>
                <span className="applicant-copy">
                  <strong>{applicant.name}</strong>
                  <span>{applicant.email}</span>
                </span>
                <span className="applicant-stage">{applicant.stage}</span>
              </li>
            ))}
          </ul>
          <p className="applicant-sample-note">Showing {vacancy.applicants.length} sample applicants.</p>
        </>
      ) : (
        <p className="applicant-empty">No applicants yet. New applications will appear here.</p>
      )}
      <div className="form-actions">
        <button className="button button-secondary" onClick={onClose} type="button">Close</button>
      </div>
    </section>
  );
}

export default function RecruitmentWorkspace({ onCreate, vacancies }) {
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    if (!dialog) return undefined;

    function closeOnEscape(event) {
      if (event.key === "Escape") setDialog(null);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [dialog]);

  return (
    <>
      <div className="page-heading recruitment-heading">
        <div>
          <h1>Recruitment</h1>
          <p className="page-description">Manage vacancies and applications</p>
        </div>
        <button className="button button-primary heading-action" onClick={() => setDialog({ type: "new" })} type="button">
          <span aria-hidden="true">+</span> Post New Vacancy
        </button>
      </div>

      <section aria-label="Vacancies" className="vacancy-grid">
        {vacancies.map((vacancy) => (
          <article className="vacancy-card" key={vacancy.id}>
            <div className="vacancy-title-row">
              <div>
                <h2>{vacancy.title}</h2>
                <p className="vacancy-department">{vacancy.department}</p>
              </div>
              <span className={`vacancy-status ${vacancy.status.toLowerCase()}`}>{vacancy.status}</span>
            </div>
            <p className="vacancy-date">Posted {formatPostedDate(vacancy.postedDate)}</p>
            <p className="vacancy-applications">{vacancy.applications} {vacancy.applications === 1 ? "Application" : "Applications"}</p>
            <button
              className="vacancy-applicants-button"
              onClick={() => setDialog({ type: "applicants", vacancy })}
              type="button"
            >
              View Applicants
            </button>
          </article>
        ))}
        {vacancies.length === 0 && (
          <p className="vacancy-empty">No vacancies yet. Post your first vacancy to get started.</p>
        )}
      </section>

      {dialog && (
        <div className="recruitment-dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDialog(null);
        }}>
          {dialog.type === "new" ? (
            <VacancyDialog onClose={() => setDialog(null)} onCreate={onCreate} />
          ) : (
            <ApplicantsDialog onClose={() => setDialog(null)} vacancy={dialog.vacancy} />
          )}
        </div>
      )}
    </>
  );
}

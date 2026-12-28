import { useRef, useState } from "react";

function getLocalDate() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

function FormField({ children, className = "", label, name, required = false, ...inputProps }) {
  return (
    <label className={`field vacancy-form-field ${className}`}>
      <span>{label}{required && <> <b>*</b></>}</span>
      {children ?? <input name={name} required={required} {...inputProps} />}
    </label>
  );
}

function FormSection({ children, className = "", title }) {
  return (
    <section className={`vacancy-form-section ${className}`}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export default function VacancyFormWorkspace({ onCancel, onCreate }) {
  const formRef = useRef(null);
  const [error, setError] = useState("");

  function saveVacancy(status) {
    const form = formRef.current;
    if (!form) return;

    const values = Object.fromEntries(new FormData(form).entries());
    const title = String(values.title ?? "").trim();
    const department = String(values.department ?? "").trim();
    const numberOfVacancies = Number(values.numberOfVacancies);

    if (!title || !department || !Number.isInteger(numberOfVacancies) || numberOfVacancies < 1) {
      setError("Enter a job title, department, and at least one vacancy.");
      return;
    }

    onCreate({
      title,
      department,
      numberOfVacancies,
      environmentType: values.environmentType,
      workMode: values.workMode,
      location: String(values.location ?? "").trim(),
      description: String(values.description ?? "").trim(),
      skills: String(values.skills ?? "").trim(),
      experience: String(values.experience ?? "").trim(),
      salaryRange: String(values.salaryRange ?? "").trim(),
      applicationDeadline: values.applicationDeadline,
      hiringManager: String(values.hiringManager ?? "").trim(),
      postedDate: getLocalDate(),
      applications: 0,
      status,
      applicants: [],
    });
  }

  function handleSubmit(event) {
    event.preventDefault();
    const form = formRef.current;
    if (!form) return;
    const selectedStatus = new FormData(form).get("vacancyStatus");
    saveVacancy(selectedStatus === "Closed" ? "Closed" : "Open");
  }

  return (
    <>
      <div className="page-heading vacancy-form-heading">
        <div>
          <h1>Post New Vacancy</h1>
          <p className="page-description">Add the role and application details for your next hire.</p>
        </div>
      </div>

      <form className="vacancy-form" noValidate onSubmit={handleSubmit} ref={formRef}>
        <FormSection className="vacancy-basic-section" title="Basic job details">
          <div className="vacancy-basic-grid">
            <FormField label="Job title" name="title" placeholder="e.g. Software Engineer" required />
            <FormField label="Department" name="department" placeholder="e.g. Engineering" required />
            <FormField label="Number of Vacancies" name="numberOfVacancies" min="1" placeholder="e.g. 2" required type="number" />
            <FormField label="Environment Type" name="environmentType">
              <select defaultValue="Full-time" name="environmentType">
                <option>Full-time</option>
                <option>Part-time</option>
                <option>Contract</option>
                <option>Internship</option>
                <option>Temporary</option>
              </select>
            </FormField>
            <FormField label="Work Mode" name="workMode">
              <select defaultValue="On-site" name="workMode">
                <option>On-site</option>
                <option>Hybrid</option>
                <option>Remote</option>
              </select>
            </FormField>
            <FormField label="Job Location" name="location" placeholder="e.g. Colombo, Sri Lanka" />
          </div>
        </FormSection>

        <FormSection className="vacancy-description-section" title="Job Description">
          <div className="vacancy-description-grid">
            <FormField label="Job Description" name="description">
              <textarea maxLength={3000} name="description" placeholder="Describe the role and its responsibilities." rows="3" />
            </FormField>
            <FormField label="Required Skills and Qualification" name="skills">
              <textarea maxLength={2000} name="skills" placeholder="List the skills and qualifications candidates need." rows="3" />
            </FormField>
            <FormField className="vacancy-inline-field" label="Experience Required" name="experience" placeholder="e.g. 3+ years" />
            <FormField className="vacancy-inline-field" label="Salary Range" name="salaryRange" placeholder="e.g. LKR 150,000-200,000" />
          </div>
        </FormSection>

        <FormSection className="vacancy-application-section" title="Application Details">
          <div className="vacancy-application-grid">
            <FormField label="Application Deadline" name="applicationDeadline" type="date" />
            <FormField label="Hiring Manager" name="hiringManager" placeholder="Enter hiring manager" />
            <FormField label="Vacancy Status" name="vacancyStatus">
              <select defaultValue="Open" name="vacancyStatus">
                <option>Open</option>
                <option>Closed</option>
              </select>
            </FormField>
          </div>
        </FormSection>

        {error && <p className="form-error vacancy-form-error" role="alert">{error}</p>}
        <div className="vacancy-form-actions">
          <button className="button button-secondary" onClick={onCancel} type="button">Cancel</button>
          <button className="button button-secondary" onClick={() => saveVacancy("Draft")} type="button">Save as Draft</button>
          <button className="button button-primary" type="submit">Publish Vacancy</button>
        </div>
      </form>
    </>
  );
}

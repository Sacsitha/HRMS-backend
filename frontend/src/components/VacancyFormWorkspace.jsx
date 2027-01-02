import { useRef, useState } from "react";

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

export default function VacancyFormWorkspace({
  departments,
  initialValues,
  onCancel,
  onSave,
  positions,
}) {
  const formRef = useRef(null);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [departmentId, setDepartmentId] = useState(initialValues?.departmentId ?? "");
  const isEditing = Boolean(initialValues);
  const availablePositions = positions.filter(
    (position) => position.departmentId === Number(departmentId),
  );

  async function saveVacancy(statusOverride) {
    const form = formRef.current;
    if (!form) return;

    const values = new FormData(form);
    const jobTitle = String(values.get("jobTitle") ?? "").trim();
    const selectedDepartmentId = Number(values.get("departmentId"));
    const numberOfVacancies = Number(values.get("numberOfVacancies"));
    if (
      !jobTitle
      || !Number.isSafeInteger(selectedDepartmentId)
      || selectedDepartmentId < 1
      || !Number.isSafeInteger(numberOfVacancies)
      || numberOfVacancies < 1
    ) {
      setError("Enter a job title, department, and at least one vacancy.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    try {
      await onSave({
        jobTitle,
        departmentId: selectedDepartmentId,
        positionId: values.get("positionId") ? Number(values.get("positionId")) : null,
        numberOfVacancies,
        environmentType: String(values.get("environmentType") ?? ""),
        workMode: String(values.get("workMode") ?? ""),
        location: String(values.get("location") ?? "").trim(),
        jobDescription: String(values.get("jobDescription") ?? "").trim(),
        requirements: String(values.get("requirements") ?? "").trim(),
        experience: String(values.get("experience") ?? "").trim(),
        salaryRange: String(values.get("salaryRange") ?? "").trim(),
        applicationDeadline: String(values.get("applicationDeadline") ?? "") || null,
        hiringManager: String(values.get("hiringManager") ?? "").trim(),
        status: statusOverride ?? String(values.get("status") ?? "Open"),
      });
    } catch (saveError) {
      setError(saveError.message || "Unable to save vacancy.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    saveVacancy(null);
  }

  return (
    <>
      <div className="page-heading vacancy-form-heading">
        <div>
          <h1>{isEditing ? "Edit Vacancy" : "Post New Vacancy"}</h1>
          <p className="page-description">Add the role and application details for your next hire.</p>
        </div>
      </div>

      <form className="vacancy-form" noValidate onSubmit={handleSubmit} ref={formRef}>
        <FormSection className="vacancy-basic-section" title="Basic job details">
          <div className="vacancy-basic-grid">
            <FormField
              defaultValue={initialValues?.title ?? ""}
              label="Job title"
              maxLength={150}
              name="jobTitle"
              placeholder="e.g. Software Engineer"
              required
            />
            <FormField label="Department" name="departmentId" required>
              <select
                name="departmentId"
                onChange={(event) => setDepartmentId(event.target.value)}
                required
                value={departmentId}
              >
                <option value="">Select a department</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>{department.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Job position" name="positionId">
              <select
                defaultValue={initialValues?.positionId ?? ""}
                name="positionId"
              >
                <option value="">No position selected</option>
                {availablePositions.map((position) => (
                  <option key={position.id} value={position.id}>{position.name}</option>
                ))}
              </select>
            </FormField>
            <FormField
              defaultValue={initialValues?.numberOfVacancies ?? 1}
              label="Number of Vacancies"
              min="1"
              name="numberOfVacancies"
              placeholder="e.g. 2"
              required
              type="number"
            />
            <FormField label="Environment Type" name="environmentType">
              <select defaultValue={initialValues?.environmentType ?? "Full-time"} name="environmentType">
                <option>Full-time</option>
                <option>Part-time</option>
                <option>Contract</option>
                <option>Internship</option>
                <option>Temporary</option>
              </select>
            </FormField>
            <FormField label="Work Mode" name="workMode">
              <select defaultValue={initialValues?.workMode ?? "On-site"} name="workMode">
                <option>On-site</option>
                <option>Hybrid</option>
                <option>Remote</option>
              </select>
            </FormField>
            <FormField
              defaultValue={initialValues?.location ?? ""}
              label="Job Location"
              maxLength={150}
              name="location"
              placeholder="e.g. Colombo, Sri Lanka"
            />
          </div>
        </FormSection>

        <FormSection className="vacancy-description-section" title="Job Description">
          <div className="vacancy-description-grid">
            <FormField label="Job Description" name="jobDescription">
              <textarea
                defaultValue={initialValues?.description ?? ""}
                maxLength={3000}
                name="jobDescription"
                placeholder="Describe the role and its responsibilities."
                rows="3"
              />
            </FormField>
            <FormField label="Required Skills and Qualification" name="requirements">
              <textarea
                defaultValue={initialValues?.skills ?? ""}
                maxLength={2000}
                name="requirements"
                placeholder="List the skills and qualifications candidates need."
                rows="3"
              />
            </FormField>
            <FormField
              className="vacancy-inline-field"
              defaultValue={initialValues?.experience ?? ""}
              label="Experience Required"
              maxLength={150}
              name="experience"
              placeholder="e.g. 3+ years"
            />
            <FormField
              className="vacancy-inline-field"
              defaultValue={initialValues?.salaryRange ?? ""}
              label="Salary Range"
              maxLength={100}
              name="salaryRange"
              placeholder="e.g. LKR 150,000-200,000"
            />
          </div>
        </FormSection>

        <FormSection className="vacancy-application-section" title="Application Details">
          <div className="vacancy-application-grid">
            <FormField
              defaultValue={initialValues?.applicationDeadline ?? ""}
              label="Application Deadline"
              name="applicationDeadline"
              type="date"
            />
            <FormField
              defaultValue={initialValues?.hiringManager ?? ""}
              label="Hiring Manager"
              maxLength={150}
              name="hiringManager"
              placeholder="Enter hiring manager"
            />
            <FormField label="Vacancy Status" name="status">
              <select defaultValue={initialValues?.status ?? "Open"} name="status">
                <option>Draft</option>
                <option>Open</option>
                <option>Closed</option>
              </select>
            </FormField>
          </div>
        </FormSection>

        {error && <p className="form-error vacancy-form-error" role="alert">{error}</p>}
        <div className="vacancy-form-actions">
          <button className="button button-secondary" disabled={isSubmitting} onClick={onCancel} type="button">Cancel</button>
          <button className="button button-secondary" disabled={isSubmitting} onClick={() => saveVacancy("Draft")} type="button">
            Save as Draft
          </button>
          <button className="button button-primary" disabled={isSubmitting} type="submit">
            {isSubmitting ? "Saving..." : isEditing ? "Save Changes" : "Save Vacancy"}
          </button>
        </div>
      </form>
    </>
  );
}

import { useState } from "react";

function getLocalDate() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

function localDateTimeValue(value) {
  if (!value) return "";
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export default function InterviewScheduleFormWorkspace({
  applications,
  initialInterview,
  interviewers,
  isSaving = false,
  onCancel,
  onSave,
}) {
  const [error, setError] = useState("");
  const [interviewType, setInterviewType] = useState(initialInterview?.type ?? "");

  async function handleSubmit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const applicationId = Number(values.get("applicationId"));
    const interviewerEmployeeId = Number(values.get("interviewerEmployeeId"));
    const dateTime = String(values.get("dateTime") ?? "");
    const meetingLocation = String(values.get("meetingLocation") ?? "").trim();

    if (!applicationId || !interviewerEmployeeId || !dateTime || !interviewType || !meetingLocation) {
      setError("Complete all required fields before saving the interview.");
      return;
    }

    const interviewDate = new Date(dateTime);
    if (!initialInterview && interviewDate <= new Date()) {
      setError("Choose an interview date and time in the future.");
      return;
    }

    setError("");
    try {
      await onSave({
        applicationId,
        interviewerEmployeeId,
        interviewDate: interviewDate.toISOString(),
        interviewType,
        durationMinutes: 60,
        meetingLocation,
      });
    } catch (saveError) {
      setError(saveError.message || "Unable to save the interview.");
    }
  }

  return (
    <>
      <div className="interview-form-heading">
        <button
          aria-label="Back to Interview Scheduling"
          className="interview-back-button"
          onClick={onCancel}
          type="button"
        >
          <span aria-hidden="true">←</span>
        </button>
        <div>
          <h1>{initialInterview ? "Update Interview" : "Interview Scheduling Form"}</h1>
          <p className="page-description">
            {initialInterview
              ? "Update the interview details."
              : "Select an applicant and interviewer, then enter the interview details."}
          </p>
        </div>
      </div>

      <form className="interview-schedule-form" noValidate onSubmit={handleSubmit}>
        <label className="field interview-form-field">
          <span>Application <b>*</b></span>
          <select
            defaultValue={initialInterview?.applicationId ?? ""}
            disabled={Boolean(initialInterview)}
            name="applicationId"
            onChange={() => setError("")}
            required
          >
            <option disabled value="">Select an application</option>
            {applications.map((application) => (
              <option key={application.applicationId} value={application.applicationId}>
                {application.candidate.fullName} · {application.vacancy.jobTitle} · {application.candidate.email}
              </option>
            ))}
          </select>
          {applications.length === 0 && <small>No applications are available to schedule.</small>}
        </label>

        <label className="field interview-form-field">
          <span>Interviewer <b>*</b></span>
          <select
            defaultValue={initialInterview?.interviewerEmployeeId ?? ""}
            name="interviewerEmployeeId"
            onChange={() => setError("")}
            required
          >
            <option disabled value="">Select an interviewer</option>
            {interviewers.map((interviewer) => (
              <option key={interviewer.employeeId} value={interviewer.employeeId}>
                {interviewer.fullName}{interviewer.email ? ` · ${interviewer.email}` : ""}
              </option>
            ))}
          </select>
          {interviewers.length === 0 && <small>No active employees are available as interviewers.</small>}
        </label>

        <div className="interview-form-date-time">
          <label className="field interview-form-field">
            <span>Interview Date &amp; Time <b>*</b></span>
            <input
              min={initialInterview ? undefined : `${getLocalDate()}T00:00`}
              name="dateTime"
              onChange={() => setError("")}
              required
              type="datetime-local"
              defaultValue={localDateTimeValue(initialInterview?.interviewDate)}
            />
          </label>
          <label className="field interview-form-field">
            <span>Interview Type <b>*</b></span>
            <select
              name="type"
              onChange={(event) => {
                setInterviewType(event.target.value);
                setError("");
              }}
              required
              value={interviewType}
            >
              <option disabled value="">Select interview type</option>
              <option value="Online">Online</option>
              <option value="On-site">On-site</option>
            </select>
          </label>
        </div>

        <label className="field interview-form-field">
          <span>Meeting Link / Location <b>*</b></span>
          <input
            defaultValue={initialInterview?.location ?? ""}
            maxLength={500}
            name="meetingLocation"
            onChange={() => setError("")}
            placeholder={interviewType === "On-site" ? "Enter office or meeting room" : "Enter video meeting link"}
            required
          />
        </label>

        {error && <p className="form-error interview-form-error" role="alert">{error}</p>}
        <div className="interview-form-actions">
          <button className="button button-secondary" disabled={isSaving} onClick={onCancel} type="button">Cancel</button>
          <button
            className="button button-primary"
            disabled={isSaving || applications.length === 0 || interviewers.length === 0}
            type="submit"
          >
            {isSaving ? "Saving..." : initialInterview ? "Update Interview" : "Schedule Interview"}
          </button>
        </div>
      </form>
    </>
  );
}

import { useMemo, useState } from "react";

function getLocalDate() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

function getLocalTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export default function InterviewScheduleFormWorkspace({
  interviews,
  onCancel,
  onSchedule,
  vacancies,
}) {
  const [error, setError] = useState("");
  const [interviewType, setInterviewType] = useState("");
  const availableVacancies = useMemo(() => {
    const openVacancies = vacancies.filter((vacancy) => vacancy.status === "Open");
    const roles = new Map(openVacancies.map((vacancy) => [vacancy.title, vacancy.title]));
    interviews.forEach((interview) => {
      if (!roles.has(interview.jobRole)) roles.set(interview.jobRole, interview.jobRole);
    });
    return [...roles.values()];
  }, [interviews, vacancies]);

  function handleSubmit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const candidate = String(values.get("candidate") ?? "").trim();
    const jobRole = String(values.get("jobRole") ?? "");
    const date = String(values.get("date") ?? "");
    const time = String(values.get("time") ?? "");
    const location = String(values.get("location") ?? "").trim();
    const today = getLocalDate();

    if (!candidate || !jobRole || !date || !time || !interviewType || !location) {
      setError("Complete all required fields before scheduling the interview.");
      return;
    }
    if (date < today || (date === today && time <= getLocalTime())) {
      setError("Choose an interview date and time in the future.");
      return;
    }

    onSchedule({
      candidate,
      jobRole,
      date,
      time,
      type: interviewType,
      location,
      status: "Upcoming",
    });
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
          <h1>Interview Scheduling Form</h1>
          <p className="page-description">Enter the details to schedule a candidate interview.</p>
        </div>
      </div>

      <form className="interview-schedule-form" noValidate onSubmit={handleSubmit}>
        <label className="field interview-form-field">
          <span>Candidate <b>*</b></span>
          <input
            autoComplete="name"
            maxLength={100}
            name="candidate"
            onChange={() => setError("")}
            placeholder="Enter candidate name"
            required
          />
        </label>

        <label className="field interview-form-field">
          <span>Job Vacancy <b>*</b></span>
          <select defaultValue="" name="jobRole" onChange={() => setError("")} required>
            <option disabled value="">Select a job vacancy</option>
            {availableVacancies.map((vacancy) => (
              <option key={vacancy} value={vacancy}>{vacancy}</option>
            ))}
          </select>
        </label>

        <div className="interview-form-date-time">
          <label className="field interview-form-field">
            <span>Interview Date <b>*</b></span>
            <input
              min={getLocalDate()}
              name="date"
              onChange={() => setError("")}
              required
              type="date"
            />
          </label>
          <label className="field interview-form-field">
            <span>Interview Time <b>*</b></span>
            <input name="time" onChange={() => setError("")} required type="time" />
          </label>
        </div>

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

        <label className="field interview-form-field">
          <span>Meeting Link / Location <b>*</b></span>
          <input
            maxLength={160}
            name="location"
            onChange={() => setError("")}
            placeholder={interviewType === "On-site" ? "Enter office or meeting room" : "Enter video meeting link"}
            required
          />
        </label>

        {error && <p className="form-error interview-form-error" role="alert">{error}</p>}
        <div className="interview-form-actions">
          <button className="button button-secondary" onClick={onCancel} type="button">Cancel</button>
          <button className="button button-primary" type="submit">Schedule Interview</button>
        </div>
      </form>
    </>
  );
}

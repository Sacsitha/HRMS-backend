function formatEnrollmentDate(date, fallback) {
  if (!date) return fallback;
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function TrainingEnrollmentConfirmation({
  course,
  onNavigateToTrainings,
}) {
  const progress = course.progress ?? 0;

  return (
    <section className="training-confirmation">
      <div className="training-confirmation-heading">
        <div className="breadcrumbs">
          My Trainings <span>/</span> Training Enrollment Confirmation
        </div>
        <h1>Training Enrollment Confirmation</h1>
        <p className="page-description">Your training enrollment details</p>
      </div>

      <div aria-live="polite" className="enrollment-success">
        <span aria-hidden="true" className="enrollment-success-icon">✓</span>
        <div>
          <h2>Enrollment Successful!</h2>
          <p>You have successfully enrolled in this training course.</p>
        </div>
      </div>

      <section aria-labelledby="confirmation-details-heading" className="confirmation-details panel">
        <h2 id="confirmation-details-heading">Enrollment Details</h2>
        <dl className="confirmation-details-grid">
          <div className="confirmation-detail">
            <dt>Course Name</dt>
            <dd>{course.title}</dd>
          </div>
          <div className="confirmation-detail">
            <dt>Trainer</dt>
            <dd>{course.trainer}</dd>
          </div>
          <div className="confirmation-detail">
            <dt>Start Date</dt>
            <dd>{formatEnrollmentDate(course.enrollmentStartDate, course.startDate)}</dd>
          </div>
          <div className="confirmation-detail">
            <dt>Mode</dt>
            <dd>{course.mode}</dd>
          </div>
          <div className="confirmation-detail">
            <dt>End Date</dt>
            <dd>{formatEnrollmentDate(course.enrollmentEndDate, course.endDate)}</dd>
          </div>
          <div className="confirmation-detail">
            <dt>Enrollment Status</dt>
            <dd>
              <span className="confirmation-status">
                {course.status === "enrolled" ? "Enrolled" : course.status}
              </span>
            </dd>
          </div>
          <div className="confirmation-detail">
            <dt>Duration</dt>
            <dd>
              {course.durationDays} {course.durationDays === 1 ? "day" : "days"}
            </dd>
          </div>
          <div className="confirmation-detail confirmation-progress-detail">
            <dt>Training Progress</dt>
            <dd>
              <div className="confirmation-progress-label">
                <span>{progress}%</span>
                <span>Completed</span>
              </div>
              <div
                aria-label="Training progress"
                aria-valuemax="100"
                aria-valuemin="0"
                aria-valuenow={progress}
                className="confirmation-progress-track"
                role="progressbar"
              >
                <span style={{ width: `${progress}%` }} />
              </div>
              <p className="confirmation-progress-note">
                Your learning progress will appear here.
              </p>
            </dd>
          </div>
        </dl>
      </section>

      <div className="confirmation-actions">
        <button
          className="button button-secondary"
          onClick={onNavigateToTrainings}
          type="button"
        >
          Back to My Trainings
        </button>
        <button
          className="button button-primary"
          onClick={onNavigateToTrainings}
          type="button"
        >
          View My Trainings
        </button>
      </div>
    </section>
  );
}

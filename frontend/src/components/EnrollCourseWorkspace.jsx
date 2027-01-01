import { useState } from "react";

export default function EnrollCourseWorkspace({
  courses,
  initialCourseId,
  onCancel,
  onEnroll,
}) {
  const [courseId, setCourseId] = useState(
    courses.some((course) => course.id === initialCourseId)
      ? String(initialCourseId)
      : "",
  );
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [mode, setMode] = useState("");
  const [comments, setComments] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const selectedCourse = courses.find((course) => course.id === Number(courseId));

  async function handleSubmit(event) {
    event.preventDefault();
    if (!selectedCourse) {
      setError("Select an available course to continue.");
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError("The end date must be on or after the start date.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const enrolled = await onEnroll(selectedCourse.id, {
        startDate,
        endDate,
        mode,
        comments: comments.trim(),
      });
      if (enrolled === false) {
        setError("This course is no longer available. Return to My Trainings and select another course.");
      }
    } catch (requestError) {
      setError(requestError.message || "Unable to enroll in this course.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="enroll-page">
      <div className="enroll-page-heading">
        <div>
          <div className="breadcrumbs">
            My Trainings <span>/</span> Enroll in Course
          </div>
          <h1>Enroll in Course</h1>
          <p className="page-description">
            Choose a course and share the details of your enrollment.
          </p>
        </div>
        <button
          className="button button-secondary"
          disabled={submitting}
          onClick={onCancel}
          type="button"
        >
          Back to My Trainings
        </button>
      </div>

      <div className="enroll-layout">
        <aside aria-live="polite" className="enrollment-course-preview panel">
          <p className="eyebrow">COURSE DETAILS</p>
          {selectedCourse ? (
            <>
              <div className="enrollment-course-tags">
                <span className="course-category">{selectedCourse.category}</span>
                <span className="course-level">{selectedCourse.level}</span>
              </div>
              <h2>{selectedCourse.title}</h2>
              <p className="enrollment-course-description">
                {selectedCourse.description}
              </p>
              <dl className="enrollment-course-details">
                <div>
                  <dt>Trainer</dt>
                  <dd>{selectedCourse.trainer}</dd>
                </div>
                <div>
                  <dt>Duration</dt>
                  <dd>
                    {selectedCourse.durationDays}{" "}
                    {selectedCourse.durationDays === 1 ? "day" : "days"}
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="enrollment-course-empty">
              Select an available course to see its details.
            </p>
          )}
        </aside>

        <form className="enrollment-form panel" onSubmit={handleSubmit}>
          <div className="enrollment-form-heading">
            <h2>Enrollment details</h2>
            <p>Fields marked as optional can be completed later.</p>
          </div>

          <label className="field" htmlFor="enrollment-course">
            Course
            <select
              id="enrollment-course"
              onChange={(event) => {
                setCourseId(event.target.value);
                setError("");
              }}
              required
              value={courseId}
            >
              <option value="">Select a course</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
          </label>

          <div className="enrollment-date-fields">
            <label className="field" htmlFor="enrollment-start-date">
              <span>
                Start Date <span className="optional-label">Optional</span>
              </span>
              <input
                id="enrollment-start-date"
                onChange={(event) => {
                  setStartDate(event.target.value);
                  setError("");
                }}
                type="date"
                value={startDate}
              />
            </label>
            <label className="field" htmlFor="enrollment-end-date">
              <span>
                End Date <span className="optional-label">Optional</span>
              </span>
              <input
                id="enrollment-end-date"
                min={startDate || undefined}
                onChange={(event) => {
                  setEndDate(event.target.value);
                  setError("");
                }}
                type="date"
                value={endDate}
              />
            </label>
          </div>

          <label className="field" htmlFor="enrollment-mode">
            Mode
            <select
              id="enrollment-mode"
              onChange={(event) => {
                setMode(event.target.value);
                setError("");
              }}
              required
              value={mode}
            >
              <option value="">Select a training mode</option>
              <option value="Online">Online</option>
              <option value="In person">In person</option>
            </select>
          </label>

          <label className="field" htmlFor="enrollment-comments">
            <span>
              Comments <span className="optional-label">Optional</span>
            </span>
            <textarea
              id="enrollment-comments"
              onChange={(event) => setComments(event.target.value)}
              placeholder="Add any notes for your training coordinator"
              rows="5"
              value={comments}
            />
          </label>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="enrollment-form-actions">
            <button
              className="button button-secondary"
              disabled={submitting}
              onClick={onCancel}
              type="button"
            >
              Cancel
            </button>
            <button
              className="button button-primary"
              disabled={!courses.length || submitting}
              type="submit"
            >
              {submitting ? "Enrolling…" : "Enroll"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

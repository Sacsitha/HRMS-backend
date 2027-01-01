import { useMemo, useState } from "react";

const trainingViews = [
  { id: "enrolled", label: "Enrolled" },
  { id: "completed", label: "Completed" },
  { id: "available", label: "Available" },
];

function formatCourseDate(value) {
  if (!value) return "—";
  if (value === "Not scheduled") return value;
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function TrainingWorkspace({ courses, onEnroll }) {
  const [activeStatus, setActiveStatus] = useState("available");
  const counts = useMemo(
    () =>
      trainingViews.reduce((result, view) => {
        result[view.id] = courses.filter((course) => course.status === view.id).length;
        return result;
      }, {}),
    [courses],
  );
  const visibleCourses = courses.filter((course) => course.status === activeStatus);

  return (
    <>
      <div className="training-heading">
        <div>
          <h1>My Trainings</h1>
          <p className="page-description">Enroll in and track your courses</p>
        </div>
      </div>

      <div aria-label="Filter courses by status" className="training-stats">
        {trainingViews.map(({ id, label }) => (
          <button
            aria-pressed={activeStatus === id}
            className={`training-stat ${activeStatus === id ? "is-active" : ""}`}
            key={id}
            onClick={() => setActiveStatus(id)}
            type="button"
          >
            <span className="training-stat-label">{label}</span>
            <strong>{counts[id]}</strong>
            <span aria-hidden="true" className="training-stat-track">
              <span className={`training-stat-fill training-stat-fill-${id}`} />
            </span>
          </button>
        ))}
      </div>

      <section aria-labelledby="training-list-heading" className="training-list panel">
        <div className="training-list-heading">
          <div>
            <h2 id="training-list-heading">
              {activeStatus === "enrolled"
                ? "My Courses"
                : `${trainingViews.find((view) => view.id === activeStatus)?.label} Courses`}
            </h2>
            <p>
              {activeStatus === "available"
                ? "Explore courses and enroll in your next learning opportunity."
                : `Your ${activeStatus} training courses and schedule.`}
            </p>
          </div>
          <span className="training-result-count">{visibleCourses.length} courses</span>
        </div>

        {activeStatus === "available" ? (
          visibleCourses.length ? (
            <div className="available-course-grid">
              {visibleCourses.map((course) => (
                <article className="available-course" key={course.id}>
                  <div className="available-course-topline">
                    <span className="course-category">{course.category}</span>
                    <span className="course-level">{course.level}</span>
                  </div>
                  <h3>{course.title}</h3>
                  <p className="available-course-description">{course.description}</p>
                  <dl className="course-details">
                    <div>
                      <dt>Duration</dt>
                      <dd>{course.durationDays} {course.durationDays === 1 ? "day" : "days"}</dd>
                    </div>
                    <div>
                      <dt>Trainer</dt>
                      <dd>{course.trainer}</dd>
                    </div>
                  </dl>
                  <button
                    className="button button-primary enroll-button"
                    onClick={() => onEnroll(course.id)}
                    type="button"
                  >
                    Enroll Course
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <p className="training-empty">There are no available courses right now.</p>
          )
        ) : (
          <div className="table-scroll">
            <table className="training-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Days</th>
                  <th>Status</th>
                  <th>Trainer</th>
                </tr>
              </thead>
              <tbody>
                {visibleCourses.map((course) => (
                  <tr key={course.id}>
                    <td className="training-course-name">{course.title}</td>
                    <td>{formatCourseDate(course.startDate)}</td>
                    <td>{formatCourseDate(course.endDate)}</td>
                    <td>{course.durationDays}</td>
                    <td>
                      <span className={`training-status training-status-${course.status}`}>
                        {course.status === "enrolled" ? "Enrolled" : "Completed"}
                      </span>
                    </td>
                    <td>{course.trainer}</td>
                  </tr>
                ))}
                {!visibleCourses.length && (
                  <tr>
                    <td className="training-empty" colSpan="6">
                      No {activeStatus} courses to show.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

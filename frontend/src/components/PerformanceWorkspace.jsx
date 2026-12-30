import { useMemo, useState } from "react";

const reviewPeriods = ["2026-Q3", "2026-Q2"];
const ratingCategories = [
  ["workQuality", "Work quality"],
  ["productivity", "Productivity"],
  ["teamwork", "Teamwork"],
  ["communication", "Communication"],
];

const initialReviews = [
  {
    id: 1,
    employee: "Kamal Silva",
    department: "IT",
    period: "2026-Q3",
    lastRating: 4.3,
    status: "Reviewed",
    ratings: { workQuality: 4, productivity: 4, teamwork: 5, communication: 4 },
  },
  {
    id: 2,
    employee: "Nimali Perera",
    department: "HR",
    period: "2026-Q3",
    lastRating: 3.8,
    status: "Reviewed",
    ratings: { workQuality: 4, productivity: 3, teamwork: 4, communication: 4 },
  },
  {
    id: 3,
    employee: "Ruwan Fernando",
    department: "Finance",
    period: "2026-Q3",
    lastRating: 4.5,
    status: "Pending",
    ratings: null,
  },
  {
    id: 4,
    employee: "Ayesha Jayasinghe",
    department: "IT",
    period: "2026-Q2",
    lastRating: 4.6,
    status: "Reviewed",
    ratings: { workQuality: 5, productivity: 4, teamwork: 5, communication: 5 },
  },
];

function averageRating(ratings) {
  const values = ratingCategories.map(([key]) => ratings[key]);
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export default function PerformanceWorkspace() {
  const [period, setPeriod] = useState(reviewPeriods[0]);
  const [reviews, setReviews] = useState(initialReviews);
  const [activeReview, setActiveReview] = useState(null);
  const [ratings, setRatings] = useState({});
  const [confirmation, setConfirmation] = useState("");

  const periodReviews = useMemo(
    () => reviews.filter((review) => review.period === period),
    [period, reviews],
  );
  const reviewedCount = periodReviews.filter((review) => review.status === "Reviewed").length;
  const pendingCount = periodReviews.length - reviewedCount;
  const ratedReviews = periodReviews.filter((review) => review.lastRating !== null);
  const average = ratedReviews.length
    ? ratedReviews.reduce((total, review) => total + review.lastRating, 0) / ratedReviews.length
    : 0;
  const distribution = [3, 4, 5].map((score) => ({
    score,
    count: ratedReviews.filter((review) => Math.round(review.lastRating) === score).length,
  }));
  const firstPending = periodReviews.find((review) => review.status === "Pending");

  function openReview(review) {
    setActiveReview(review);
    setRatings(review.ratings ?? {});
    setConfirmation("");
  }

  function closeReview() {
    setActiveReview(null);
    setRatings({});
  }

  function submitReview(event) {
    event.preventDefault();
    const overallRating = averageRating(ratings);
    setReviews((current) =>
      current.map((review) =>
        review.id === activeReview.id
          ? { ...review, ratings, lastRating: overallRating, status: "Reviewed" }
          : review,
      ),
    );
    setConfirmation(`Review for ${activeReview.employee} submitted in this preview.`);
    closeReview();
  }

  return (
    <>
      <header className="performance-heading">
        <div>
          <div className="breadcrumbs">HRMS <span>/</span> Performance</div>
          <p className="eyebrow">PEOPLE &amp; CULTURE</p>
          <h1>Performance Management</h1>
          <p className="page-description">Review progress and recognize your team’s contributions.</p>
        </div>
        <div className="performance-controls">
          <label className="period-picker">
            <span>Review period</span>
            <select onChange={(event) => setPeriod(event.target.value)} value={period}>
              {reviewPeriods.map((reviewPeriod) => (
                <option key={reviewPeriod} value={reviewPeriod}>{reviewPeriod}</option>
              ))}
            </select>
          </label>
          <button
            className="button button-primary submit-review-button"
            disabled={!firstPending}
            onClick={() => firstPending && openReview(firstPending)}
            type="button"
          >
            {firstPending ? "Submit review" : "All reviews complete"}
          </button>
        </div>
      </header>

      <div className="preview-notice">
        <span aria-hidden="true">i</span>
        <p><strong>Preview mode</strong> Sample review data; updates stay in this browser session and are not saved to HRMS.</p>
      </div>

      {confirmation && <p className="performance-confirmation" role="status">{confirmation}</p>}

      <section aria-label="Review summary" className="performance-stats">
        <article className="stat-card">
          <span>Team members</span>
          <strong>{periodReviews.length}</strong>
          <small>in this review period</small>
        </article>
        <article className="stat-card">
          <span>Reviewed</span>
          <strong>{reviewedCount}</strong>
          <small>reviews submitted</small>
        </article>
        <article className="stat-card stat-card-pending">
          <span>Pending</span>
          <strong>{pendingCount}</strong>
          <small>awaiting review</small>
        </article>
        <article className="stat-card">
          <span>Team average</span>
          <strong>{average ? `${average.toFixed(1)} / 5` : "—"}</strong>
          <small>based on available ratings</small>
        </article>
      </section>

      <div className="performance-content">
        <section aria-labelledby="reviews-title" className="panel performance-table-panel">
          <div className="performance-panel-heading">
            <div>
              <h2 id="reviews-title">Team reviews</h2>
              <p>Review and track your team’s performance</p>
            </div>
            <span className="period-tag">{period}</span>
          </div>
          <div className="performance-table-scroll">
            <table className="performance-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Period</th>
                  <th>Last rating</th>
                  <th>Status</th>
                  <th className="performance-action-cell">Action</th>
                </tr>
              </thead>
              <tbody>
                {periodReviews.map((review) => (
                  <tr className={review.status === "Pending" ? "performance-pending-row" : ""} key={review.id}>
                    <td>
                      <div className="employee-name">{review.employee}</div>
                      <span className="employee-subtitle">{review.department} team</span>
                    </td>
                    <td>{review.department}</td>
                    <td>{review.period}</td>
                    <td>{review.lastRating ? `${review.lastRating.toFixed(1)} / 5` : "—"}</td>
                    <td>
                      <span className={`review-status ${review.status === "Reviewed" ? "status-reviewed" : "status-pending"}`}>
                        <span aria-hidden="true" />
                        {review.status}
                      </span>
                    </td>
                    <td className="performance-action-cell">
                      <button
                        className={`button ${review.status === "Pending" ? "button-primary" : "button-secondary"} review-action`}
                        onClick={() => openReview(review)}
                        type="button"
                      >
                        {review.status === "Pending" ? "Review" : "View"}
                      </button>
                    </td>
                  </tr>
                ))}
                {periodReviews.length === 0 && (
                  <tr><td className="performance-empty" colSpan="6">No team reviews for this period.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="performance-table-footer">
            <span>Showing {periodReviews.length} team {periodReviews.length === 1 ? "member" : "members"}</span>
            <span>Updated just now</span>
          </div>
        </section>

        <aside aria-labelledby="distribution-title" className="panel rating-panel">
          <div className="performance-panel-heading">
            <div>
              <h2 id="distribution-title">Rating distribution</h2>
              <p>Team ratings in {period}</p>
            </div>
          </div>
          <div className="distribution-list">
            {distribution.map(({ score, count }) => {
              const percentage = ratedReviews.length ? (count / ratedReviews.length) * 100 : 0;
              return (
                <div className="distribution-item" key={score}>
                  <div className="distribution-label">
                    <span>{score} stars</span>
                    <strong>{count}</strong>
                  </div>
                  <div
                    aria-label={`${count} ${score}-star ${count === 1 ? "rating" : "ratings"}`}
                    className="distribution-track"
                    role="img"
                  >
                    <span style={{ width: `${percentage}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="rating-panel-footer">
            <span>Average rating</span>
            <strong>{average ? `${average.toFixed(1)} / 5` : "No ratings yet"}</strong>
          </div>
        </aside>
      </div>

      <p className="performance-footnote">
        Reviews are visible to employees after submission. This frontend preview does not save to the HRMS API.
      </p>

      {activeReview && (
        <div className="review-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeReview();
        }}>
          <section aria-labelledby="review-modal-title" aria-modal="true" className="review-modal" role="dialog">
            <div className="review-modal-heading">
              <div>
                <span className="eyebrow">{activeReview.period} REVIEW</span>
                <h2 id="review-modal-title">{activeReview.status === "Pending" ? "Review team member" : "Performance review"}</h2>
                <p>{activeReview.employee} <span>·</span> {activeReview.department}</p>
              </div>
              <button aria-label="Close review" className="modal-close" onClick={closeReview} type="button">×</button>
            </div>
            <form onSubmit={submitReview}>
              <div className="rating-fields">
                {ratingCategories.map(([key, label]) => (
                  <fieldset className="rating-field" key={key}>
                    <legend>{label}</legend>
                    <div className="star-picker" role="group" aria-label={`${label} rating`}>
                      {[1, 2, 3, 4, 5].map((score) => (
                        <button
                          aria-label={`${score} ${score === 1 ? "star" : "stars"}`}
                          aria-pressed={ratings[key] === score}
                          className={ratings[key] >= score ? "star-button is-rated" : "star-button"}
                          key={score}
                          onClick={() => setRatings((current) => ({ ...current, [key]: score }))}
                          type="button"
                        >
                          ★
                        </button>
                      ))}
                      <span className="rating-value">{ratings[key] ? `${ratings[key]} / 5` : "Not rated"}</span>
                    </div>
                  </fieldset>
                ))}
              </div>
              <div className="review-modal-actions">
                <button className="button button-secondary" onClick={closeReview} type="button">Cancel</button>
                <button
                  className="button button-primary"
                  disabled={ratingCategories.some(([key]) => !ratings[key])}
                  type="submit"
                >
                  {activeReview.status === "Pending" ? "Submit review" : "Save changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

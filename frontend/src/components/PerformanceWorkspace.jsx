import { useEffect, useMemo, useState } from "react";
import { performanceApi } from "../api.js";

const ratingCategories = [
  ["workQuality", "Work quality"],
  ["productivity", "Productivity"],
  ["teamwork", "Teamwork"],
  ["communication", "Communication"],
];

function currentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
}

function averageRating(ratings) {
  return ratingCategories.reduce((total, [key]) => total + Number(ratings[key] || 0), 0) / ratingCategories.length;
}

export default function PerformanceWorkspace({
  onNavigate,
  canReviewOthers,
}) {
  const [period, setPeriod] = useState(currentPeriod);
  const [periods, setPeriods] = useState([currentPeriod()]);
  const [reviews, setReviews] = useState([]);
  const [activeReview, setActiveReview] = useState(null);
  const [ratings, setRatings] = useState({});
  const [comments, setComments] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  async function loadReviews(selectedPeriod = period) {
    setError("");
    const response = await performanceApi.getTeamReviews(selectedPeriod);
    const items = response.data.items ?? [];
    setReviews(items);
    setPeriods(response.data.periods ?? [selectedPeriod]);
    return items;
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    performanceApi.getTeamReviews(period)
      .then((response) => {
        if (!active) return;
        setReviews(response.data.items ?? []);
        setPeriods(response.data.periods ?? [period]);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [period]);

  useEffect(() => {
    if (!activeReview) return undefined;
    function handleKeyDown(event) {
      if (event.key === "Escape" && !submitting) setActiveReview(null);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeReview, submitting]);

  const reviewedCount = reviews.filter((review) => review.status === "Reviewed").length;
  const pendingCount = reviews.length - reviewedCount;
  const reviewedRatings = reviews.filter((review) => review.lastRating !== null);
  const teamAverage = reviewedRatings.length
    ? reviewedRatings.reduce((total, review) => total + Number(review.lastRating), 0) / reviewedRatings.length
    : null;
  const distribution = useMemo(
    () => [1, 2, 3, 4, 5].map((score) => ({
      score,
      count: reviewedRatings.filter((review) => Math.round(Number(review.lastRating)) === score).length,
    })),
    [reviews],
  );
  const firstPending = reviews.find((review) => review.status === "Pending");

  function openReview(review) {
    if (!canReviewOthers && review.status !== "Reviewed") return;
    setActiveReview(review);
    setRatings(review.ratings ?? {});
    setComments(review.comments ?? "");
    setConfirmation("");
    setFormError("");
  }

  async function submitReview(event) {
    event.preventDefault();
    if (!activeReview || !canReviewOthers || submitting) return;
    if (ratingCategories.some(([key]) => !Number.isInteger(Number(ratings[key])) || Number(ratings[key]) < 1 || Number(ratings[key]) > 5)) {
      setFormError("Select a rating from 1 to 5 for every category.");
      return;
    }
    setSubmitting(true);
    setFormError("");
    let evaluationId = activeReview.evaluationId;
    try {
      if (!evaluationId) {
        const created = await performanceApi.createEvaluation({
          employeeId: activeReview.employeeId,
          periodLabel: activeReview.periodLabel,
        });
        evaluationId = created.data.evaluationId;
        setActiveReview((current) => current ? { ...current, evaluationId } : current);
      }
      await performanceApi.updateEvaluation(evaluationId, {
        ...ratings,
        strengths: comments.trim() || null,
      });
      await performanceApi.submitEvaluation(evaluationId);
      setConfirmation(`Review for ${activeReview.employeeName} saved to HRMS.`);
      setActiveReview(null);
      await loadReviews(period);
    } catch (requestError) {
      setFormError(requestError.message);
      try {
        const refreshedReviews = await loadReviews(period);
        const refreshedReview = refreshedReviews.find(
          (review) => review.employeeId === activeReview.employeeId,
        );
        if (refreshedReview) {
          setActiveReview(refreshedReview);
        }
      } catch (reloadError) {
        setError(reloadError.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <header className="performance-heading">
        <div>
          <div className="breadcrumbs">HRMS <span>/</span> Performance</div>
          <h1>Performance Management</h1>
          <p className="page-description">Review progress and recognize your team’s contributions.</p>
        </div>
        <div className="performance-controls">
          <button className="button button-secondary" onClick={() => onNavigate("my-performance")} type="button">
            My performance
          </button>
          <label className="period-picker">
            <span>Review period</span>
            <select onChange={(event) => setPeriod(event.target.value)} value={period}>
              {[...new Set([period, ...periods])]
                .sort((first, second) => second.localeCompare(first))
                .map((reviewPeriod) => (
                  <option key={reviewPeriod} value={reviewPeriod}>{reviewPeriod}</option>
                ))}
            </select>
          </label>
          {canReviewOthers && (
            <button
              className="button button-primary submit-review-button"
              disabled={!firstPending || loading}
              onClick={() => firstPending && openReview(firstPending)}
              type="button"
            >
              {firstPending ? "Submit review" : "All reviews complete"}
            </button>
          )}
        </div>
      </header>

      {confirmation && <p className="performance-confirmation" role="status">{confirmation}</p>}
      {error && <p className="performance-load-error" role="alert">{error}</p>}

      {loading ? (
        <section aria-live="polite" className="performance-loading panel">Loading team reviews from HRMS…</section>
      ) : (
        <>
          <section aria-label="Review summary" className="performance-stats">
            <article className="stat-card">
              <span>Team members</span>
              <strong>{reviews.length}</strong>
              <small>in {period}</small>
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
              <strong>{teamAverage === null ? "—" : `${teamAverage.toFixed(1)} / 5`}</strong>
              <small>submitted ratings</small>
            </article>
          </section>

          <div className="performance-content" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
            <section aria-labelledby="reviews-title" className="panel performance-table-panel">
              <div className="performance-panel-heading">
                <div>
                  <h2 id="reviews-title">Team reviews</h2>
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
                    {reviews.map((review) => (
                      <tr className={review.status === "Pending" ? "performance-pending-row" : ""} key={review.employeeId}>
                        <td><div className="employee-name">{review.employeeName}</div></td>
                        <td>{review.departmentName}</td>
                        <td>{review.periodLabel}</td>
                        <td>{review.lastRating === null ? "—" : `${Number(review.lastRating).toFixed(1)} / 5`}</td>
                        <td>
                          <span className={`review-status ${review.status === "Reviewed" ? "status-reviewed" : "status-pending"}`}>
                            <span aria-hidden="true" />
                            {review.status}
                          </span>
                        </td>
                        <td className="performance-action-cell">
                          {(review.status === "Reviewed" || canReviewOthers) ? (
                            <button
                              className={`button ${review.status === "Pending" ? "button-primary" : "button-secondary"} review-action`}
                              onClick={() => openReview(review)}
                              type="button"
                            >
                              {review.status === "Pending" ? "Review" : "View"}
                            </button>
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                    {reviews.length === 0 && (
                      <tr><td className="performance-empty" colSpan="6">No employees are assigned to your review scope.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="performance-table-footer">
                <span>Showing {reviews.length} team {reviews.length === 1 ? "member" : "members"}</span>
                <span>{period}</span>
              </div>
            </section>

            <aside aria-labelledby="distribution-title" className="panel rating-panel">
              <div className="performance-panel-heading">
                <div>
                  <h2 id="distribution-title">Rating distribution</h2>
                  <p>Submitted ratings in {period}</p>
                </div>
              </div>
              <div className="distribution-list">
                {distribution.map(({ score, count }) => {
                  const percentage = reviewedRatings.length ? (count / reviewedRatings.length) * 100 : 0;
                  return (
                    <div className="distribution-item" key={score}>
                      <div className="distribution-label"><span>{score} stars</span><strong>{count}</strong></div>
                      <div aria-label={`${count} ${score}-star ratings`} className="distribution-track" role="img">
                        <span style={{ width: `${percentage}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="rating-panel-footer">
                <span>Average rating</span>
                <strong>{teamAverage === null ? "No ratings yet" : `${teamAverage.toFixed(1)} / 5`}</strong>
              </div>
            </aside>
          </div>
        </>
      )}

      {activeReview && (
        <div className="review-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !submitting) setActiveReview(null);
        }}>
          <section aria-labelledby="review-modal-title" aria-modal="true" className="review-modal" role="dialog">
            <div className="review-modal-heading">
              <div>
                <span className="eyebrow">{activeReview.periodLabel} REVIEW</span>
                <h2 id="review-modal-title">{activeReview.status === "Pending" ? "Submit Review" : "Performance review"}</h2>
                <p>{activeReview.employeeName} <span>·</span> {activeReview.departmentName}</p>
              </div>
              <button aria-label="Close review" className="modal-close" disabled={submitting} onClick={() => setActiveReview(null)} type="button">×</button>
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
                          aria-pressed={Number(ratings[key]) === score}
                          className={Number(ratings[key]) >= score ? "star-button is-rated" : "star-button"}
                          disabled={activeReview.status === "Reviewed" || !canReviewOthers || submitting}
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
              <label className="field comments-field">
                <span>Comments</span>
                <textarea
                  maxLength={2000}
                  onChange={(event) => setComments(event.target.value)}
                  placeholder="Write feedback for the employee"
                  readOnly={activeReview.status === "Reviewed" || !canReviewOthers}
                  rows="4"
                  value={comments}
                />
              </label>
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="review-modal-actions">
                <button className="button button-secondary" disabled={submitting} onClick={() => setActiveReview(null)} type="button">
                  {activeReview.status === "Reviewed" ? "Close" : "Cancel"}
                </button>
                {activeReview.status !== "Reviewed" && canReviewOthers && (
                  <button className="button button-primary" disabled={submitting} type="submit">
                    {submitting ? "Saving review…" : "Submit review"}
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

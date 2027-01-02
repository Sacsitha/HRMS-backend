import { useEffect, useMemo, useState } from "react";
import { ApiError, performanceApi } from "../api.js";

const ratingCategories = [
  ["workQuality", "Quality of work"],
  ["teamwork", "Teamwork"],
  ["communication", "Communication"],
  ["productivity", "Productivity"],
];

function currentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
}

function periodRange(period) {
  const match = /^(\d{4})-Q([1-4])$/.exec(period);
  if (!match) return null;
  const year = Number(match[1]);
  const quarter = Number(match[2]);
  const month = (quarter - 1) * 3;
  return {
    start: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
    end: new Date(Date.UTC(year, month + 3, 0)).toISOString().slice(0, 10),
  };
}

export default function MyPerformanceWorkspace({
  employeeId,
  showTeamLink,
  onNavigate,
}) {
  const [history, setHistory] = useState([]);
  const [goals, setGoals] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      performanceApi.getMyHistory(),
      performanceApi.getMyGoals(employeeId),
    ])
      .then(([historyResponse, goalsResponse]) => {
        if (!active) return;
        const reviews = historyResponse.data.evaluations ?? [];
        setHistory(reviews);
        setGoals(goalsResponse.data.items ?? []);
        setSelectedPeriod(reviews[0]?.periodLabel ?? currentPeriod());
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [employeeId]);

  const periods = useMemo(() => {
    return [...new Set([currentPeriod(), ...history.map((review) => review.periodLabel)])]
      .sort((first, second) => second.localeCompare(first));
  }, [history]);
  const selectedReview = history.find((review) => review.periodLabel === selectedPeriod) ?? null;
  const latestReview = history[0] ?? null;
  const periodHistory = history.filter((review) => review.periodLabel <= selectedPeriod);
  const averageRating = periodHistory.length
    ? periodHistory.reduce((total, review) => total + Number(review.overallRating), 0) / periodHistory.length
    : null;
  const selectedRange = periodRange(selectedPeriod);
  const periodGoals = selectedRange
    ? goals.filter((goal) => {
      const start = new Date(goal.startDate).toISOString().slice(0, 10);
      const due = new Date(goal.dueDate).toISOString().slice(0, 10);
      return start <= selectedRange.end && due >= selectedRange.start && goal.status !== "Cancelled";
    })
    : [];
  const completedGoals = periodGoals.filter((goal) => goal.status === "Completed" || goal.progress === 100).length;

  if (loading) {
    return <section aria-live="polite" className="performance-loading panel">Loading your saved performance reviews…</section>;
  }
  if (error) {
    return <section className="performance-load-error panel"><h1>Unable to load your performance</h1><p role="alert">{error}</p></section>;
  }

  return (
    <>
      <header className="my-performance-heading">
        <div>
          <h1>My Performance</h1>
          <p className="page-description">Track your progress, goals, and review history.</p>
          <label className="my-performance-period">
            <span className="sr-only">Review period</span>
            <select onChange={(event) => setSelectedPeriod(event.target.value)} value={selectedPeriod}>
              {periods.map((period) => <option key={period} value={period}>{period}</option>)}
            </select>
          </label>
        </div>
        <div className="my-performance-actions">
          {showTeamLink && (
            <button className="button button-secondary" onClick={() => onNavigate("performance")} type="button">
              Team reviews
            </button>
          )}
        </div>
      </header>

      <section aria-label="My performance summary" className="performance-stats my-performance-stats">
        <article className="stat-card">
          <span>Period rating</span>
          <strong>{selectedReview ? `${Number(selectedReview.overallRating).toFixed(1)} / 5` : "—"}</strong>
          <small>{selectedReview?.periodLabel ?? `No review for ${selectedPeriod}`}</small>
        </article>
        <article className="stat-card">
          <span>Average rating</span>
          <strong>{averageRating === null ? "—" : `${averageRating.toFixed(1)} / 5`}</strong>
          <small>through {selectedPeriod}</small>
        </article>
        <article className="stat-card">
          <span>Reviews completed</span>
          <strong>{periodHistory.length}</strong>
          <small>through {selectedPeriod}</small>
        </article>
        <article className="stat-card">
          <span>Goals completed</span>
          <strong>{completedGoals} of {periodGoals.length}</strong>
          <small>{selectedPeriod}</small>
        </article>
      </section>

      <div className="my-performance-grid">
        <section aria-labelledby="overall-rating-title" className="panel overall-rating-panel">
          <div className="performance-panel-heading">
            <div>
              <h2 id="overall-rating-title">Overall rating</h2>
              <p>{selectedReview
                ? `Reviewed by ${selectedReview.reviewerName || "your manager"}`
                : `No submitted review for ${selectedPeriod}`}</p>
            </div>
            {selectedReview && (
              <span className="period-tag">
                {selectedPeriod === latestReview?.periodLabel ? "Latest review" : "Selected review"}
              </span>
            )}
          </div>
          <div className="overall-rating-summary">
            <strong>{selectedReview ? Number(selectedReview.overallRating).toFixed(1) : "—"}</strong>
            {selectedReview && (
              <div aria-label={`${Number(selectedReview.overallRating).toFixed(1)} out of 5 stars`} className="overall-rating-stars" role="img">
                {[1, 2, 3, 4, 5].map((star) => (
                  <span
                    className={Number(selectedReview.overallRating) >= star - 0.5 ? "is-filled" : ""}
                    key={star}
                  >
                    ★
                  </span>
                ))}
              </div>
            )}
          </div>
          {selectedReview && (
            <div className="rating-breakdown">
              {ratingCategories.map(([key, label]) => {
                const rating = Number(selectedReview[key] ?? 0);
                return (
                  <div className="rating-breakdown-row" key={key}>
                    <span>{label}</span>
                    <div aria-label={`${label}: ${rating} out of 5`} className="rating-breakdown-track" role="img">
                      <span style={{ width: `${rating * 20}%` }} />
                    </div>
                    <strong>{rating} / 5</strong>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="goals-title" className="panel goals-panel">
          <div className="performance-panel-heading">
            <div>
              <h2 id="goals-title">My goals</h2>
              <p>Progress toward your objectives in {selectedPeriod}</p>
            </div>
            <span className="period-tag">{completedGoals} of {periodGoals.length} complete</span>
          </div>
          <div className="goals-list">
            {periodGoals.map((goal, index) => {
              const progress = Math.max(0, Math.min(100, goal.progress));
              const color = index % 3 === 0 ? "goal-green" : index % 3 === 1 ? "goal-blue" : "goal-amber";
              return (
                <article className="goal-item" key={goal.goalId}>
                  <div className="goal-copy">
                    <h3>{goal.title}</h3>
                    <strong className={color}>{progress}%</strong>
                  </div>
                  <div aria-label={`${goal.title}: ${progress}% complete`} className="goal-track" role="img">
                    <span className={color} style={{ width: `${progress}%` }} />
                  </div>
                </article>
              );
            })}
            {periodGoals.length === 0 && <p className="performance-no-goals">No goals for this review period.</p>}
          </div>
        </section>
      </div>

      <section aria-labelledby="review-history-title" className="panel review-history-panel">
        <div className="performance-panel-heading">
          <div>
            <h2 id="review-history-title">Review History</h2>
            <p>Reviews you have received</p>
          </div>
          <span className="history-count">{history.length} {history.length === 1 ? "review" : "reviews"}</span>
        </div>
        <div className="performance-table-scroll">
          <table className="performance-table history-table">
            <thead>
              <tr>
                <th>Period</th>
                <th>Reviewer</th>
                <th>Rating</th>
                <th>Comment</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {history.map((review) => (
                <tr key={review.evaluationId}>
                  <td>{review.periodLabel}</td>
                  <td>{review.reviewerName || "Manager"}</td>
                  <td><strong className="history-rating">{Number(review.overallRating).toFixed(1)}</strong></td>
                  <td className="history-comment">{review.strengths || "—"}</td>
                  <td><span className="review-status status-reviewed"><span aria-hidden="true" />Reviewed</span></td>
                </tr>
              ))}
              {history.length === 0 && (
                <tr><td className="performance-empty" colSpan="5">No submitted reviews are available yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

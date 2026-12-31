import { useState } from "react";

const monthFormatter = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
});

const interviewTabs = ["Upcoming", "Completed", "Cancelled"];
const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function localDateString(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function formatInterviewDate(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function formatInterviewTime(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(2026, 0, 1, hours, minutes));
}

function getCalendarDays(month) {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = firstDay.getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();

  return Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    if (day < 1 || day > daysInMonth) return null;
    return localDateString(new Date(month.getFullYear(), month.getMonth(), day));
  });
}

function CalendarPanel({
  filters,
  interviews,
  month,
  onClearFilters,
  onFilterChange,
  onMonthChange,
  onSelectDate,
  vacancies,
  selectedDate,
}) {
  const calendarDays = getCalendarDays(month);
  const interviewDates = new Set(interviews.map((interview) => interview.date));

  return (
    <section aria-label="Interview calendar" className="interview-calendar-panel">
      <div className="interview-calendar-heading">
        <button
          aria-label="Previous month"
          className="calendar-month-button"
          onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          type="button"
        >
          ‹
        </button>
        <h2>{monthFormatter.format(month)}</h2>
        <button
          aria-label="Next month"
          className="calendar-month-button"
          onClick={() => onMonthChange(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          type="button"
        >
          ›
        </button>
      </div>
      <div aria-label={monthFormatter.format(month)} className="interview-calendar-grid" role="grid">
        {weekDays.map((day) => (
          <span aria-label={day} className="calendar-weekday" key={day} role="columnheader">{day}</span>
        ))}
        {calendarDays.map((date, index) => {
          if (!date) return <span aria-hidden="true" className="calendar-empty-day" key={`empty-${index}`} />;
          const day = Number(date.slice(-2));
          const isSelected = selectedDate === date;
          const isHighlighted = isSelected;

          return (
            <button
              aria-label={`${formatInterviewDate(date)}${interviewDates.has(date) ? ", interviews scheduled" : ""}`}
              aria-pressed={isSelected}
              className={`calendar-day${isHighlighted ? " is-highlighted" : ""}${interviewDates.has(date) ? " has-interviews" : ""}`}
              key={date}
              onClick={() => onSelectDate(isSelected ? "" : date)}
              role="gridcell"
              type="button"
            >
              <span>{day}</span>
              {interviewDates.has(date) && <i aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="interview-filters">
        <div className="interview-filter-heading">
          <h3><span aria-hidden="true">▽</span> Filters</h3>
          <button onClick={onClearFilters} type="button">Clear all</button>
        </div>
        <label className="interview-filter-field">
          <span>Job Vacancy</span>
          <select name="filterVacancy" onChange={(event) => onFilterChange("vacancy", event.target.value)} value={filters.vacancy}>
            <option value="all">All vacancies</option>
            {vacancies.map((vacancy) => <option key={vacancy.id} value={vacancy.id}>{vacancy.title}</option>)}
          </select>
        </label>
        <label className="interview-filter-field">
          <span>Interview Status</span>
          <select name="filterStatus" onChange={(event) => onFilterChange("status", event.target.value)} value={filters.status}>
            <option value="all">All statuses</option>
            {interviewTabs.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
        </label>
        <label className="interview-filter-field">
          <span>Date Range</span>
          <select name="filterDateRange" onChange={(event) => onFilterChange("dateRange", event.target.value)} value={filters.dateRange}>
            <option value="all">All dates</option>
            <option value="month">This month</option>
            <option value="selected">Selected calendar day</option>
          </select>
        </label>
        <button className="button button-primary interview-apply-filters" type="submit">Apply Filters</button>
      </div>
    </section>
  );
}

function InterviewRows({ interviews, isLoading, onEditInterview, onUpdateStatus }) {
  const [openActions, setOpenActions] = useState(null);

  if (isLoading) {
    return <div aria-live="polite" className="interview-empty-state">Loading interviews...</div>;
  }

  if (!interviews.length) {
    return (
      <div className="interview-empty-state">
        No interviews in this view. Change the filters or schedule an interview.
      </div>
    );
  }

  return (
    <div className="interview-table-scroll">
      <table className="interview-table">
        <thead>
          <tr>
            <th>Candidate</th>
            <th>Job Role</th>
            <th>Date &amp; Time</th>
            <th>Interview Type &amp; Location</th>
            <th>Status</th>
            <th><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {interviews.map((interview) => (
            <tr key={interview.id}>
              <td>
                <div className="interview-candidate">
                  <span aria-hidden="true" className="candidate-avatar">
                    {interview.candidate.split(" ").map((part) => part[0]).join("")}
                  </span>
                  <span className="interview-cell-copy">
                    <strong>{interview.candidate}</strong>
                    <span>{interview.jobRole}</span>
                  </span>
                </div>
              </td>
              <td>{interview.jobRole}</td>
              <td>
                <span className="interview-cell-copy">
                  <span>{formatInterviewDate(interview.date)}</span>
                  <span>{formatInterviewTime(interview.time)}</span>
                </span>
              </td>
              <td>
                <span className="interview-cell-copy">
                  <span>{interview.type}</span>
                  <span>{interview.location || "Location to be confirmed"}</span>
                </span>
              </td>
              <td><span className={`interview-status ${interview.status.toLowerCase()}`}>{interview.status}</span></td>
              <td className="interview-action-cell">
                <button
                  aria-expanded={openActions === interview.id}
                  aria-label={`Actions for ${interview.candidate}`}
                  className="interview-more-button"
                  onClick={() => setOpenActions(openActions === interview.id ? null : interview.id)}
                  type="button"
                >
                  ···
                </button>
                {openActions === interview.id && (
                  <div className="interview-action-menu">
                    {interview.status === "Upcoming" ? (
                      <>
                        <button onClick={() => {
                          onEditInterview(interview);
                          setOpenActions(null);
                        }} type="button">Edit interview</button>
                        <button onClick={() => {
                          onUpdateStatus(interview.id, "Completed");
                          setOpenActions(null);
                        }} type="button">Mark completed</button>
                        <button onClick={() => {
                          onUpdateStatus(interview.id, "Cancelled");
                          setOpenActions(null);
                        }} type="button">Cancel interview</button>
                      </>
                    ) : (
                      <span>Interview {interview.status.toLowerCase()}</span>
                    )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function InterviewSchedulingWorkspace({
  interviews,
  error,
  isLoading,
  onBack,
  onEditInterview,
  onOpenSchedule,
  onApplyFilters,
  onPageChange,
  onRetry,
  onUpdateStatus,
  pagination,
  summary,
  successMessage,
  vacancies,
}) {
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState("");
  const [activeTab, setActiveTab] = useState("Upcoming");
  const [draftFilters, setDraftFilters] = useState({ vacancy: "all", status: "all", dateRange: "all" });
  const [filters, setFilters] = useState({ vacancy: "all", status: "all", dateRange: "all" });

  function currentQuery(nextFilters = filters, tab = activeTab) {
    const statusName = nextFilters.status === "all" ? tab : nextFilters.status;
    const query = {
      page: 1,
      status: { Upcoming: "Scheduled", Completed: "Completed", Cancelled: "Cancelled" }[statusName],
      vacancyId: nextFilters.vacancy === "all" ? "" : nextFilters.vacancy,
      from: "",
      to: "",
    };

    if (nextFilters.dateRange === "month") {
      query.from = new Date(month.getFullYear(), month.getMonth(), 1).toISOString();
      query.to = new Date(month.getFullYear(), month.getMonth() + 1, 1).toISOString();
    } else if (nextFilters.dateRange === "selected" && selectedDate) {
      const [year, monthNumber, day] = selectedDate.split("-").map(Number);
      query.from = new Date(year, monthNumber - 1, day).toISOString();
      query.to = new Date(year, monthNumber - 1, day + 1).toISOString();
    }

    return query;
  }

  function applyFilters(event) {
    event.preventDefault();
    setFilters(draftFilters);
    if (draftFilters.status !== "all") setActiveTab(draftFilters.status);
    onApplyFilters(currentQuery(draftFilters));
  }

  function clearFilters() {
    const clearedFilters = { vacancy: "all", status: "all", dateRange: "all" };
    setDraftFilters(clearedFilters);
    setFilters(clearedFilters);
    setSelectedDate("");
    onApplyFilters(currentQuery(clearedFilters));
  }

  function changeTab(tab) {
    setActiveTab(tab);
    const clearedStatus = { ...filters, status: "all" };
    setFilters(clearedStatus);
    setDraftFilters(clearedStatus);
    onApplyFilters(currentQuery(clearedStatus, tab));
  }

  return (
    <>
      {successMessage && <p className="notice notice-success" role="status">{successMessage}</p>}
      <div className="interview-page-heading">
        <button aria-label="Back to Recruitment" className="interview-back-button" onClick={onBack} type="button">
          <span aria-hidden="true">←</span>
        </button>
        <div className="interview-page-title">
          <p className="interview-breadcrumb"><button onClick={onBack} type="button">Recruitment</button><span>/</span> Interviews</p>
          <h1>Interview Scheduling</h1>
          <p className="page-description">Schedule and manage interviews for candidates</p>
        </div>
        <button
          className="button button-primary interview-schedule-button"
          onClick={onOpenSchedule}
          type="button"
        >
          <span aria-hidden="true">+</span> Schedule Interview
        </button>
      </div>

      <section aria-label="Interview summary" className="interview-summary-grid">
        {[
          ["Total Interviews", summary?.total ?? "—", "All Interviews", "total"],
          ["Upcoming", summary?.upcoming ?? "—", "Scheduled Interviews", "upcoming"],
          ["Completed", summary?.completed ?? "—", "Finished Reviews", "completed"],
          ["Cancelled", summary?.cancelled ?? "—", "Cancelled interviews", "cancelled"],
        ].map(([label, value, caption, tone]) => (
          <article className={`interview-summary-card ${tone}`} key={label}>
            <h2>{label}</h2>
            <strong>{value}</strong>
            <p>{caption}</p>
          </article>
        ))}
      </section>

      <div className="interview-workspace-grid">
        <form onSubmit={applyFilters}>
          <CalendarPanel
            filters={draftFilters}
            interviews={interviews}
            month={month}
            onClearFilters={clearFilters}
            onFilterChange={(name, value) => setDraftFilters((current) => ({ ...current, [name]: value }))}
            onMonthChange={setMonth}
            onSelectDate={setSelectedDate}
            selectedDate={selectedDate}
            vacancies={vacancies}
          />
        </form>
        <section aria-label="Scheduled interviews" className="interview-list-panel">
          <div aria-label="Interview status" className="interview-tabs" role="tablist">
            {interviewTabs.map((tab) => (
              <button
                aria-selected={activeTab === tab}
                className={`interview-tab${activeTab === tab ? " is-active" : ""}`}
                key={tab}
                onClick={() => changeTab(tab)}
                role="tab"
                type="button"
              >
                {tab} Interviews
              </button>
            ))}
          </div>
          <InterviewRows
            interviews={interviews}
            isLoading={isLoading}
            onEditInterview={onEditInterview}
            onUpdateStatus={onUpdateStatus}
          />
          {error && (
            <div className="api-inline-error" role="alert">
              <span>{error}</span>
              <button className="button button-secondary" onClick={onRetry} type="button">Retry</button>
            </div>
          )}
          {pagination?.totalPages > 1 && (
            <div aria-label="Interview pages" className="interview-pagination">
              <button
                className="button button-secondary"
                disabled={pagination.page <= 1 || isLoading}
                onClick={() => onPageChange(pagination.page - 1)}
                type="button"
              >
                Previous
              </button>
              <span>Page {pagination.page} of {pagination.totalPages}</span>
              <button
                className="button button-secondary"
                disabled={pagination.page >= pagination.totalPages || isLoading}
                onClick={() => onPageChange(pagination.page + 1)}
                type="button"
              >
                Next
              </button>
            </div>
          )}
        </section>
      </div>

    </>
  );
}

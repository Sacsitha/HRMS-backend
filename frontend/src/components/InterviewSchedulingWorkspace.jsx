import { useMemo, useState } from "react";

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
  roleOptions,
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
          const isHighlighted = isSelected || (!selectedDate && date === "2026-10-16");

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
            {roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}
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

function ScheduleInterviewDialog({ onClose, onSchedule, vacancies, interviews }) {
  const jobRoles = [...new Set([
    ...vacancies.map((vacancy) => vacancy.title),
    ...interviews.map((interview) => interview.jobRole),
  ])];

  function handleSubmit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    onSchedule({
      candidate: String(values.get("candidate")).trim(),
      jobRole: String(values.get("jobRole")),
      date: String(values.get("date")),
      time: String(values.get("time")),
      type: String(values.get("type")),
      location: String(values.get("location")).trim(),
      status: "Upcoming",
    });
    onClose();
  }

  return (
    <form
      aria-labelledby="schedule-interview-title"
      aria-modal="true"
      className="recruitment-dialog interview-schedule-dialog"
      onSubmit={handleSubmit}
      role="dialog"
    >
      <div className="recruitment-dialog-heading">
        <div>
          <p className="recruitment-eyebrow">RECRUITMENT</p>
          <h2 id="schedule-interview-title">Schedule Interview</h2>
          <p className="page-description">Add a candidate interview to the schedule.</p>
        </div>
        <button aria-label="Close dialog" className="recruitment-dialog-close" onClick={onClose} type="button">×</button>
      </div>
      <label className="field">
        <span>Candidate name <b>*</b></span>
        <input autoFocus maxLength={100} name="candidate" placeholder="Enter candidate name" required />
      </label>
      <label className="field">
        <span>Job role <b>*</b></span>
        <select name="jobRole" required defaultValue="">
          <option disabled value="">Select a job role</option>
          {jobRoles.map((role) => <option key={role}>{role}</option>)}
        </select>
      </label>
      <div className="interview-schedule-fields">
        <label className="field">
          <span>Date <b>*</b></span>
          <input name="date" required type="date" />
        </label>
        <label className="field">
          <span>Time <b>*</b></span>
          <input name="time" required type="time" />
        </label>
      </div>
      <label className="field">
        <span>Interview type</span>
        <select defaultValue="Online" name="type">
          <option>Online</option>
          <option>On-site</option>
        </select>
      </label>
      <label className="field">
        <span>Location or meeting link</span>
        <input maxLength={160} name="location" placeholder="e.g. Google Meet or Main Office" />
      </label>
      <div className="form-actions">
        <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
        <button className="button button-primary" type="submit">Schedule Interview</button>
      </div>
    </form>
  );
}

function InterviewRows({ interviews, onUpdateStatus }) {
  const [openActions, setOpenActions] = useState(null);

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
  onBack,
  onSchedule,
  onUpdateStatus,
  summary,
  vacancies,
}) {
  const [month, setMonth] = useState(new Date(2026, 9, 1));
  const [selectedDate, setSelectedDate] = useState("");
  const [activeTab, setActiveTab] = useState("Upcoming");
  const [draftFilters, setDraftFilters] = useState({ vacancy: "all", status: "all", dateRange: "all" });
  const [filters, setFilters] = useState({ vacancy: "all", status: "all", dateRange: "all" });
  const [dialogOpen, setDialogOpen] = useState(false);

  const filteredInterviews = useMemo(() => interviews.filter((interview) => {
    if (filters.status === "all" && interview.status !== activeTab) return false;
    if (filters.vacancy !== "all" && interview.jobRole !== filters.vacancy) return false;
    if (filters.status !== "all" && interview.status !== filters.status) return false;
    if (filters.dateRange === "month" &&
        (Number(interview.date.slice(0, 4)) !== month.getFullYear() ||
          Number(interview.date.slice(5, 7)) !== month.getMonth() + 1)) return false;
    if (filters.dateRange === "selected" && interview.date !== selectedDate) return false;
    return true;
  }), [activeTab, filters, interviews, month, selectedDate]);

  function applyFilters(event) {
    event.preventDefault();
    setFilters(draftFilters);
  }

  function clearFilters() {
    const clearedFilters = { vacancy: "all", status: "all", dateRange: "all" };
    setDraftFilters(clearedFilters);
    setFilters(clearedFilters);
    setSelectedDate("");
  }

  function changeTab(tab) {
    setActiveTab(tab);
    if (filters.status !== "all") {
      const clearedStatus = { ...filters, status: "all" };
      setFilters(clearedStatus);
      setDraftFilters(clearedStatus);
    }
  }

  const roleOptions = [...new Set([
    ...vacancies.map((vacancy) => vacancy.title),
    ...interviews.map((interview) => interview.jobRole),
  ])];

  return (
    <>
      <div className="interview-page-heading">
        <button aria-label="Back to Recruitment" className="interview-back-button" onClick={onBack} type="button">
          <span aria-hidden="true">←</span>
        </button>
        <div className="interview-page-title">
          <p className="interview-breadcrumb"><button onClick={onBack} type="button">Recruitment</button><span>/</span> Interviews</p>
          <h1>Interview Scheduling</h1>
          <p className="page-description">Schedule and manage interviews for candidates</p>
        </div>
        <button className="button button-primary interview-schedule-button" onClick={() => setDialogOpen(true)} type="button">
          <span aria-hidden="true">+</span> Schedule Interview
        </button>
      </div>

      <section aria-label="Interview summary" className="interview-summary-grid">
        {[
          ["Total Interviews", summary.total, "All Interviews", "total"],
          ["Upcoming", summary.upcoming, "Scheduled Interviews", "upcoming"],
          ["Completed", summary.completed, "Finished Reviews", "completed"],
          ["Cancelled", summary.cancelled, "Cancelled interviews", "cancelled"],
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
            roleOptions={roleOptions}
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
          <InterviewRows interviews={filteredInterviews} onUpdateStatus={onUpdateStatus} />
        </section>
      </div>

      {dialogOpen && (
        <div className="recruitment-dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDialogOpen(false);
        }}>
          <ScheduleInterviewDialog
            interviews={interviews}
            onClose={() => setDialogOpen(false)}
            onSchedule={onSchedule}
            vacancies={vacancies}
          />
        </div>
      )}
    </>
  );
}

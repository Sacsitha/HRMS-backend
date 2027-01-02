export default function BackendUnavailableWorkspace({ description, title }) {
  return (
    <section aria-labelledby="backend-unavailable-title" className="backend-unavailable panel">
      <span aria-hidden="true" className="backend-unavailable-icon">!</span>
      <p className="eyebrow">BACKEND API REQUIRED</p>
      <h1 id="backend-unavailable-title">{title}</h1>
      <p>{description}</p>
      <span className="backend-unavailable-note">
        This workflow is unavailable until the backend exposes the required API. No sample records are shown as live data.
      </span>
    </section>
  );
}

// Shared small UI primitives used across Leave and Attendance workspaces.

export function WorkspaceNotice({ children, variant = "info" }) {
  const icon = variant === "success" ? "✓" : variant === "error" ? "!" : "i";
  const role = variant === "error" ? "alert" : variant === "success" ? "status" : undefined;

  return (
    <div className={`notice notice-${variant}`} role={role}>
      <span aria-hidden="true" className="notice-mark">
        {icon}
      </span>
      <div>{children}</div>
    </div>
  );
}

export function StatusBadge({ status }) {
  const normalized = String(status || "PENDING").toUpperCase();
  const variant = normalized.toLowerCase();

  return <span className={`status-badge status-${variant}`}>{normalized}</span>;
}

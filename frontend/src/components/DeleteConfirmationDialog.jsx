import { useState } from "react";

export default function DeleteConfirmationDialog({ entityName, entityType, onCancel, onConfirm }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      // The server records this reason with the soft-delete audit event.
      const result = await onConfirm(reason.trim());
      if (result?.error) setError(result.error);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to delete this record.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="delete-dialog-backdrop">
      <section
        aria-describedby="delete-dialog-description"
        aria-labelledby="delete-dialog-title"
        aria-modal="true"
        className="delete-dialog"
        role="dialog"
      >
        <form onSubmit={handleSubmit}>
          <h2 id="delete-dialog-title">Delete {entityType}?</h2>
          <p id="delete-dialog-description">
            Are you sure you want to delete <strong>{entityName}</strong>? This record will be soft deleted and retained in the audit history.
          </p>
          <label className="field">
            <span>Reason for deletion <b>*</b></span>
            <textarea
              autoFocus
              maxLength={2000}
              onChange={(event) => {
                setReason(event.target.value);
                setError("");
              }}
              required
              rows={4}
              value={reason}
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button className="button button-secondary" disabled={submitting} onClick={onCancel} type="button">
              Cancel
            </button>
            <button className="button button-danger" disabled={submitting || !reason.trim()} type="submit">
              {submitting ? "Deleting..." : `Delete ${entityType}`}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

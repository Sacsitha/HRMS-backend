import { useEffect, useMemo, useState } from "react";
import DeleteConfirmationDialog from "./DeleteConfirmationDialog.jsx";

function SearchIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.7" />
      <path d="m16 16 4.5 4.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}

function Notice({ children, variant = "info" }) {
  return (
    <div className={`notice notice-${variant}`} role={variant === "success" ? "status" : undefined}>
      <span aria-hidden="true" className="notice-mark">{variant === "success" ? "✓" : "i"}</span>
      <div>{children}</div>
    </div>
  );
}

function EntityForm({
  actionLabel,
  departments,
  entityLabel,
  initialValues,
  mode,
  onSubmit,
  resetKey,
  selectedName,
}) {
  const [values, setValues] = useState(initialValues);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    // Reset the form when a different record is selected without discarding in-progress edits on rerenders.
    setValues({
      name: initialValues.name,
      description: initialValues.description,
      departmentId: initialValues.departmentId,
    });
    setError("");
  }, [initialValues.name, initialValues.description, initialValues.departmentId, resetKey]);

  function updateField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      const result = await onSubmit(values);
      if (result?.error) {
        setError(result.error);
        return;
      }
      if (mode === "add") setValues(initialValues);
    } catch (submitError) {
      setError(submitError.message || `Unable to save ${entityLabel.toLowerCase()}.`);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="form-card" onSubmit={handleSubmit}>
      <div className="form-card-heading">
        <div>
          <h3>{mode === "add" ? `Add ${entityLabel}` : `Edit ${entityLabel}`}</h3>
          <p>{mode === "add" ? "Create a new record" : selectedName || "Select a row to edit"}</p>
        </div>
        {mode === "edit" && <span className="form-state">Updates are sent to HRMS</span>}
      </div>

      <label className="field">
        <span>{entityLabel} name <b>*</b></span>
        <input
          autoComplete="off"
          maxLength={100}
          disabled={isSubmitting}
          name="name"
          onChange={updateField}
          placeholder={`Enter ${entityLabel.toLowerCase()} name`}
          required
          value={values.name}
        />
      </label>

      {departments && (
        <label className="field">
          <span>Department <b>*</b></span>
          <select
            name="departmentId"
            disabled={isSubmitting}
            onChange={updateField}
            required
            value={values.departmentId}
          >
            <option value="">Select a department</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>{department.name}</option>
            ))}
          </select>
        </label>
      )}

      <label className="field">
        <span>Description</span>
        <textarea
          maxLength={5000}
          disabled={isSubmitting}
          name="description"
          onChange={updateField}
          placeholder={`Describe this ${entityLabel.toLowerCase()}`}
          rows="3"
          value={values.description}
        />
      </label>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="form-actions">
        {mode === "edit" && (
          <button className="button button-secondary" disabled={!selectedName || isSubmitting} type="button" onClick={() => setValues(initialValues)}>
            Reset
          </button>
        )}
        <button className="button button-primary" disabled={isSubmitting || (mode === "edit" && !selectedName)} type="submit">
          {isSubmitting ? "Saving..." : actionLabel}
        </button>
      </div>
    </form>
  );
}

export default function ManagementWorkspace({
  activeRole,
  departments,
  entityLabel,
  items,
  onCreate,
  onDelete,
  onUpdate,
  successMessage,
  loading = false,
  loadError = "",
  onRetry,
  type,
}) {
  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? null);
  const [itemToDelete, setItemToDelete] = useState(null);
  const entityKey = type === "position" ? "positions" : "departments";
  const canManage = activeRole === "HR Manager"
    || (type === "position" && ["System Administrator", "HR Officer"].includes(activeRole));
  const canDelete = type === "department"
    ? activeRole === "HR Manager"
    : ["System Administrator", "HR Manager"].includes(activeRole);

  useEffect(() => {
    setSelectedId(items[0]?.id ?? null);
    setQuery("");
    setDepartmentFilter("all");
  }, [entityKey]);

  useEffect(() => {
    if (!items.some((item) => item.id === selectedId)) {
      setSelectedId(items[0]?.id ?? null);
    }
  }, [items, selectedId]);

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return items.filter((item) => {
      const matchesQuery =
        !normalizedQuery ||
        item.name.toLowerCase().includes(normalizedQuery) ||
        item.departmentName?.toLowerCase().includes(normalizedQuery);
      const matchesDepartment =
        departmentFilter === "all" || String(item.departmentId) === departmentFilter;
      return matchesQuery && matchesDepartment;
    });
  }, [departmentFilter, items, query]);

  const selectedItem = items.find((item) => item.id === selectedId) ?? null;
  const totalCount =
    type === "position"
      ? items.length
      : departments.reduce((total, department) => total + department.employees, 0);
  const countLabel = type === "position" ? "positions" : "employees";

  async function addItem(values) {
    const normalizedName = values.name.trim().toLowerCase();
    const duplicate = items.some((item) => {
      const sameName = item.name.toLowerCase() === normalizedName;
      return type === "position"
        ? sameName && item.departmentId === Number(values.departmentId)
        : sameName;
    });
    if (duplicate) {
      return { error: `A ${entityLabel.toLowerCase()} with this name already exists.` };
    }

    return onCreate({
      name: values.name.trim(),
      ...(values.description.trim() ? { description: values.description.trim() } : {}),
      ...(type === "position" ? { departmentId: Number(values.departmentId) } : {}),
    });
  }

  async function editItem(values) {
    if (!selectedItem) return { error: `Select a ${entityLabel.toLowerCase()} first.` };

    const normalizedName = values.name.trim().toLowerCase();
    const duplicate = items.some((item) => {
      if (item.id === selectedItem.id || item.name.toLowerCase() !== normalizedName) return false;
      return type === "position"
        ? item.departmentId === Number(values.departmentId)
        : true;
    });
    if (duplicate) {
      return { error: `A ${entityLabel.toLowerCase()} with this name already exists.` };
    }

    return onUpdate(selectedItem.id, {
      name: values.name.trim(),
      ...(values.description.trim() ? { description: values.description.trim() } : {}),
      ...(type === "position" ? { departmentId: Number(values.departmentId) } : {}),
    });
  }

  const emptyValues = useMemo(() => ({ name: "", description: "", departmentId: "" }), []);
  const selectedValues = useMemo(
    () => selectedItem
      ? {
          name: selectedItem.name,
          description: selectedItem.description ?? "",
          departmentId: selectedItem.departmentId ?? "",
        }
      : emptyValues,
    [emptyValues, selectedItem],
  );

  if (loading) {
    return <section aria-live="polite" className="performance-loading panel">Loading departments…</section>;
  }
  if (loadError) {
    return (
      <section className="performance-load-error panel">
        <h1>Unable to load departments</h1>
        <p role="alert">{loadError}</p>
        <button className="button button-secondary" onClick={onRetry} type="button">Retry</button>
      </section>
    );
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="breadcrumbs">Employee <span>/</span> {entityLabel} management</div>
          <h1>{entityLabel} Management</h1>
          <p className="page-description">
            {type === "position"
              ? "Maintain job titles and department assignments."
              : "Organize departments and maintain a clear company structure."}
          </p>
        </div>
        {canManage && (
          <button
            className="button button-primary heading-action"
            onClick={() => document.getElementById("add-form")?.scrollIntoView({ behavior: "smooth", block: "center" })}
            type="button"
          >
            <span aria-hidden="true">+</span> Add {entityLabel}
          </button>
        )}
      </div>

      <Notice>
        <strong>Organization management</strong>
        <span>
          {type === "position"
            ? "Keep job titles and department assignments up to date so employees can be assigned accurately."
            : "Keep the organization structure accurate. Changes are reflected across employee records."}
        </span>
      </Notice>

      <section aria-labelledby="list-heading" className="panel list-panel">
        <div className="panel-heading">
          <div>
            <h2 id="list-heading">{type === "position" ? "Job positions" : "Departments"}</h2>
            <p>Live records from your HRMS organization</p>
          </div>
          <span className="record-count">
            {items.length} {entityLabel.toLowerCase()}{items.length === 1 ? "" : "s"}
            {type === "department" && (
              <>
                <span className="count-divider">·</span>
                {totalCount} {countLabel}
              </>
            )}
          </span>
        </div>

        <div className="table-tools">
          <label className="search-field">
            <SearchIcon />
            <input
              aria-label={`Search ${entityLabel.toLowerCase()}`}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={type === "position" ? "Search by title or department" : "Search by department name"}
              value={query}
            />
          </label>
          {type === "position" && (
            <label className="filter-field">
              <span className="sr-only">Filter by department</span>
              <select onChange={(event) => setDepartmentFilter(event.target.value)} value={departmentFilter}>
                <option value="all">All departments</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>{department.name}</option>
                ))}
              </select>
            </label>
          )}
          <span className="result-summary">
            Showing {filteredItems.length} of {items.length}
          </span>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{type === "position" ? "Position title" : "Department name"}</th>
                {type === "position" ? (
                  <>
                    <th>Department</th>
                    <th className="number-cell">Employees</th>
                    <th className="number-cell">Vacancies</th>
                  </>
                ) : (
                  <>
                    <th className="number-cell">Employees</th>
                    <th className="number-cell">Positions</th>
                    <th className="number-cell">Vacancies</th>
                  </>
                )}
                <th className="action-cell">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const department = departments.find((entry) => entry.id === item.departmentId);
                return (
                  <tr className={selectedId === item.id ? "is-selected" : ""} key={item.id}>
                    <td className="name-cell">{item.name}</td>
                    {type === "position" ? (
                      <>
                        <td>{department?.name ?? item.departmentName ?? "Unassigned"}</td>
                        <td className="number-cell">{item.employees}</td>
                        <td className="number-cell">{item.vacancies}</td>
                      </>
                    ) : (
                      <>
                        <td className="number-cell">{item.employees}</td>
                        <td className="number-cell">{item.positionCount}</td>
                        <td className="number-cell">{item.vacancyCount}</td>
                      </>
                    )}
                    <td className="action-cell">
                      <div className="management-row-actions">
                        <button
                          aria-label={`Edit ${item.name}`}
                          className="text-button"
                          onClick={() => setSelectedId(item.id)}
                          type="button"
                          hidden={!canManage}
                        >
                          Edit
                        </button>
                        {canDelete && (
                          <button
                            aria-label={`Delete ${item.name}`}
                            className="text-button delete-row-button"
                            onClick={() => setItemToDelete(item)}
                            type="button"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredItems.length === 0 && (
                <tr>
                  <td className="empty-state" colSpan={5}>
                    {items.length === 0
                      ? `No ${entityLabel.toLowerCase()} records yet.`
                      : `No ${entityLabel.toLowerCase()} match your search.`}
                  </td>
                </tr>
              )}
              {type === "department" && (
                <tr className="total-row">
                  <td>Organization totals</td>
                  <td className="number-cell">{departments.reduce((sum, item) => sum + item.employees, 0)}</td>
                  <td className="number-cell">{departments.reduce((sum, item) => sum + item.positionCount, 0)}</td>
                  <td className="number-cell">{departments.reduce((sum, item) => sum + item.vacancyCount, 0)}</td>
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>Showing {filteredItems.length ? 1 : 0}–{filteredItems.length} of {filteredItems.length}</span>
          <div className="pagination">
            <button disabled type="button">Previous</button>
            <span>1</span>
            <button disabled type="button">Next</button>
          </div>
        </div>
      </section>

      {canManage && (
        <div className="forms-grid">
          <div id="add-form">
            <EntityForm
              actionLabel={`Add ${entityLabel}`}
              departments={type === "position" ? departments : undefined}
              entityLabel={type === "position" ? "Position" : "Department"}
              initialValues={emptyValues}
              mode="add"
              onSubmit={addItem}
              resetKey={entityKey}
            />
          </div>
          <EntityForm
            actionLabel="Save changes"
            entityLabel={type === "position" ? "Position" : "Department"}
            initialValues={selectedValues}
            mode="edit"
            onSubmit={editItem}
            resetKey={selectedId}
            selectedName={selectedItem?.name}
          />
        </div>
      )}

      <Notice variant="success">
        <strong>{successMessage || "Connected to live organization data"}</strong>
        <span>{successMessage ? "The HRMS API confirmed the change." : "Changes are sent directly to the HRMS API."}</span>
      </Notice>
      <p className="page-footnote">
        Required fields are marked <b>*</b>. The current API stores department and position names, plus department assignments.
      </p>
      {itemToDelete && (
        <DeleteConfirmationDialog
          entityName={itemToDelete.name}
          entityType={entityLabel.toLowerCase()}
          onCancel={() => setItemToDelete(null)}
          onConfirm={async (reason) => {
            const result = await onDelete(itemToDelete.id, reason);
            if (!result?.error) {
              setItemToDelete(null);
              setSelectedId(null);
            }
            return result;
          }}
        />
      )}
    </>
  );
}

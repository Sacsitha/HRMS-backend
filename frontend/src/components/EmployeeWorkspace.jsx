import { useMemo, useState } from "react";

const employeeTabs = [
  ["Directory", "directory"],
  ["Departments", "departments"],
  ["Job Positions", "positions"],
];

const documentTypes = [
  ["identity", "Passport / NIC copy"],
  ["contract", "Signed employment contract"],
  ["bank", "Bank account details"],
  ["medical", "Medical certificate"],
];

const allowedDocumentTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const maxDocumentSize = 5 * 1024 * 1024;
const pageSize = 4;

function SearchIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.7" />
      <path d="m16 16 4.5 4.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="m14 5 5 5M4 20l4.3-.9L19.6 7.8a2.1 2.1 0 0 0-3-3L5.3 16.1 4 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  );
}

function initialsFor(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function displayDate(date) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" })
    .format(new Date(`${date}T12:00:00`));
}

function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

function exportEmployees(employees, departments) {
  const rows = [
    ["Employee ID", "Name", "Email", "Department", "Position", "Joined", "Status"],
    ...employees.map((employee) => [
      employee.id,
      employee.fullName,
      employee.email,
      departments.find((department) => department.id === employee.departmentId)?.name ?? "",
      employee.jobTitle,
      employee.joined,
      employee.status,
    ]),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "employees.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function EmployeeTabs({ activeView, onNavigate }) {
  return (
    <nav aria-label="Employee workspace" className="employee-tabs">
      {employeeTabs.map(([label, view]) => (
        <button
          aria-current={activeView === view ? "page" : undefined}
          className={`employee-tab${activeView === view ? " is-active" : ""}`}
          key={view}
          onClick={() => onNavigate(view)}
          type="button"
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

function EmployeeDetailsDialog({ employee, department, onClose }) {
  if (!employee) return null;

  return (
    <div className="employee-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section aria-labelledby="employee-details-title" aria-modal="true" className="employee-dialog" role="dialog">
        <div className="employee-dialog-heading">
          <div className="employee-avatar employee-avatar-large">{initialsFor(employee.fullName)}</div>
          <div>
            <h2 id="employee-details-title">{employee.fullName}</h2>
            <p>{employee.id} · {employee.jobTitle}</p>
          </div>
          <button aria-label="Close employee details" className="employee-dialog-close" onClick={onClose} type="button">×</button>
        </div>
        <dl className="employee-detail-grid">
          <div><dt>Email</dt><dd>{employee.email}</dd></div>
          <div><dt>Phone</dt><dd>{employee.phone || "Not provided"}</dd></div>
          <div><dt>Department</dt><dd>{department?.name ?? "Unassigned"}</dd></div>
          <div><dt>Position</dt><dd>{employee.jobTitle || "Not provided"}</dd></div>
          <div><dt>Joined</dt><dd>{displayDate(employee.joined)}</dd></div>
          <div><dt>Status</dt><dd><span className={`employee-status status-${employee.status.toLowerCase()}`}>{employee.status}</span></dd></div>
        </dl>
      </section>
    </div>
  );
}

function QuickEditDialog({ employee, onClose, onSave }) {
  const [values, setValues] = useState(() => ({
    fullName: employee?.fullName ?? "",
    email: employee?.email ?? "",
    phone: employee?.phone ?? "",
  }));
  const [error, setError] = useState("");

  if (!employee) return null;

  function submit(event) {
    event.preventDefault();
    const result = onSave(employee.id, values);
    if (result?.error) {
      setError(result.error);
      return;
    }
    onClose();
  }

  return (
    <div className="employee-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <form aria-labelledby="employee-edit-title" aria-modal="true" className="employee-dialog" onSubmit={submit} role="dialog">
        <div className="employee-dialog-heading">
          <div>
            <h2 id="employee-edit-title">Edit employee</h2>
            <p>{employee.id} · Update basic directory details</p>
          </div>
          <button aria-label="Close edit employee" className="employee-dialog-close" onClick={onClose} type="button">×</button>
        </div>
        <div className="employee-dialog-fields">
          <label className="employee-form-field"><span>Full name <b>*</b></span><input maxLength="150" onChange={(event) => setValues({ ...values, fullName: event.target.value })} required value={values.fullName} /></label>
          <label className="employee-form-field"><span>Email <b>*</b></span><input maxLength="150" onChange={(event) => setValues({ ...values, email: event.target.value })} required type="email" value={values.email} /></label>
          <label className="employee-form-field"><span>Phone</span><input maxLength="20" onChange={(event) => setValues({ ...values, phone: event.target.value })} type="tel" value={values.phone} /></label>
        </div>
        {error && <p className="employee-form-error" role="alert">{error}</p>}
        <div className="employee-form-actions">
          <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
          <button className="button button-primary" type="submit">Save changes</button>
        </div>
      </form>
    </div>
  );
}

function EmployeeDirectory({
  activeView,
  departments,
  employees,
  notice,
  onNavigate,
  onUpdate,
}) {
  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(() => Math.max(1, Math.ceil(employees.length / pageSize)));
  const [viewingEmployee, setViewingEmployee] = useState(null);
  const [editingEmployee, setEditingEmployee] = useState(null);

  const filteredEmployees = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return employees.filter((employee) => {
      const departmentMatches =
        departmentFilter === "all" || String(employee.departmentId) === departmentFilter;
      const statusMatches = statusFilter === "all" || employee.status.toLowerCase() === statusFilter;
      const searchMatches = !normalizedQuery || [
        employee.id, employee.fullName, employee.email, employee.jobTitle,
      ].some((value) => String(value ?? "").toLowerCase().includes(normalizedQuery));
      return departmentMatches && statusMatches && searchMatches;
    });
  }, [departmentFilter, employees, query, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const firstItem = filteredEmployees.length ? (currentPage - 1) * pageSize + 1 : 0;
  const pageEmployees = filteredEmployees.slice(firstItem - 1, firstItem - 1 + pageSize);

  function updateSearch(setter, value) {
    setter(value);
    setPage(1);
  }

  return (
    <>
      <header className="employee-page-heading">
        <div>
          <p className="employee-breadcrumb">HRMS WORKSPACE <span>/</span> PEOPLE</p>
          <h1>Employee</h1>
          <p className="employee-page-description">Manage employee records, departments, and job positions.</p>
        </div>
        <div className="employee-heading-actions">
          <button className="button button-secondary" onClick={() => exportEmployees(filteredEmployees, departments)} type="button">Export CSV</button>
          <button className="button button-primary" onClick={() => onNavigate("addEmployee")} type="button"><span aria-hidden="true">+</span> Add Employee</button>
        </div>
      </header>

      <section aria-label="Employee directory" className="employee-directory-panel">
        <EmployeeTabs activeView={activeView} onNavigate={onNavigate} />
        <div className="employee-directory-tools">
          <label className="employee-search">
            <SearchIcon />
            <input
              aria-label="Search employee, email, or ID"
              onChange={(event) => updateSearch(setQuery, event.target.value)}
              placeholder="Search employee, email, or ID"
              value={query}
            />
          </label>
          <label className="employee-filter">
            <span className="sr-only">Filter by department</span>
            <select onChange={(event) => updateSearch(setDepartmentFilter, event.target.value)} value={departmentFilter}>
              <option value="all">All Departments</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label>
          <label className="employee-filter">
            <span className="sr-only">Filter by status</span>
            <select onChange={(event) => updateSearch(setStatusFilter, event.target.value)} value={statusFilter}>
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>

        <div className="employee-table-scroll">
          <table className="employee-table">
            <thead>
              <tr>
                <th scope="col">ID</th><th aria-label="Photo" scope="col" />
                <th scope="col">Name</th><th scope="col">Email</th>
                <th scope="col">Department</th><th scope="col">Position</th>
                <th scope="col">Joined</th><th scope="col">Status</th><th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pageEmployees.map((employee) => {
                const department = departments.find((entry) => entry.id === employee.departmentId);
                return (
                  <tr key={employee.id}>
                    <td className="employee-id-cell">{employee.id}</td>
                    <td><span aria-hidden="true" className="employee-avatar">{initialsFor(employee.fullName)}</span></td>
                    <td className="employee-name-cell">{employee.fullName}</td>
                    <td>{employee.email}</td>
                    <td>{department?.name ?? "Unassigned"}</td>
                    <td>{employee.jobTitle}</td>
                    <td>{displayDate(employee.joined)}</td>
                    <td><span className={`employee-status status-${employee.status.toLowerCase()}`}>{employee.status}</span></td>
                    <td>
                      <div className="employee-row-actions">
                        <button aria-label={`View ${employee.fullName}`} className="employee-icon-button" onClick={() => setViewingEmployee(employee)} type="button"><EyeIcon /></button>
                        <button aria-label={`Edit ${employee.fullName}`} className="employee-icon-button" onClick={() => setEditingEmployee(employee)} type="button"><EditIcon /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {pageEmployees.length === 0 && (
                <tr><td className="employee-empty-state" colSpan="9">No employees match your search and filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="employee-table-footer">
          <span>Showing {firstItem}–{Math.min(firstItem + pageSize - 1, filteredEmployees.length)} of {filteredEmployees.length} employees</span>
          <nav aria-label="Employee pages" className="employee-pagination">
            <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} type="button">Previous</button>
            {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
              <button
                aria-current={currentPage === pageNumber ? "page" : undefined}
                className={currentPage === pageNumber ? "is-current" : ""}
                key={pageNumber}
                onClick={() => setPage(pageNumber)}
                type="button"
              >
                {pageNumber}
              </button>
            ))}
            <button disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} type="button">Next</button>
          </nav>
        </div>
      </section>

      {notice && <div className="notice notice-success" role="status"><span aria-hidden="true" className="notice-mark">✓</span><div><strong>{notice}</strong><span>Changes are visible in this browser preview only.</span></div></div>}
      <EmployeeDetailsDialog
        department={departments.find((entry) => entry.id === viewingEmployee?.departmentId)}
        employee={viewingEmployee}
        onClose={() => setViewingEmployee(null)}
      />
      <QuickEditDialog key={editingEmployee?.id ?? "closed"} employee={editingEmployee} onClose={() => setEditingEmployee(null)} onSave={onUpdate} />
    </>
  );
}

function nextEmployeeId(employees) {
  const highestId = employees.reduce((highest, employee) => {
    const numericId = Number(String(employee.id).replace(/\D/g, ""));
    return Number.isFinite(numericId) ? Math.max(highest, numericId) : highest;
  }, 0);
  return `EMP-${String(highestId + 1).padStart(3, "0")}`;
}

function getEmployeeFormFields(departments, employees) {
  return [
    {
      title: "Personal details",
      description: "Required for employee directory and HR records.",
      fields: [
        { label: "Full name", name: "fullName", required: true, autoComplete: "name" },
        { label: "NIC / ID number", name: "nationalId", required: true, maxLength: 30 },
        { label: "Date of birth", name: "dateOfBirth", type: "date", required: true },
        { label: "Gender", name: "gender", type: "select", required: true, options: ["Female", "Male", "Non-binary", "Prefer not to say"] },
        { label: "Nationality", name: "nationality", required: true, defaultValue: "Sri Lankan" },
        { label: "Marital status", name: "maritalStatus", type: "select", required: true, options: ["Single", "Married", "Divorced", "Widowed", "Prefer not to say"] },
      ],
    },
    {
      title: "Contact information",
      description: "Primary details for employee communication and payroll notifications.",
      fields: [
        { label: "Email", name: "email", type: "email", required: true, autoComplete: "email" },
        { label: "Phone", name: "phone", type: "tel", required: true, autoComplete: "tel", maxLength: 20 },
        { label: "Address", name: "address", required: true, autoComplete: "street-address" },
        { label: "City", name: "city", required: true, autoComplete: "address-level2" },
        { label: "Country", name: "country", required: true, defaultValue: "Sri Lanka", autoComplete: "country-name" },
        { label: "ZIP code", name: "zipCode", required: true, maxLength: 16, autoComplete: "postal-code" },
      ],
    },
    {
      title: "Employment details",
      description: "Core employment information used for directory and role-based access.",
      fields: [
        { label: "Employee ID", name: "employeeId", required: true, defaultValue: nextEmployeeId(employees) },
        { label: "Department", name: "departmentId", type: "select", required: true, options: departments.map((department) => ({ value: String(department.id), label: department.name })) },
        { label: "Job title", name: "jobTitle", required: true },
        { label: "Role", name: "role", type: "select", required: true, options: ["Employee", "HR Officer", "Department Manager", "Recruiter", "Payroll Officer", "Training Coordinator"] },
        { label: "Start date", name: "startDate", type: "date", required: true },
        { label: "Manager", name: "manager", required: true, defaultValue: "Jane Doe" },
        { label: "Status", name: "status", type: "select", required: true, options: ["Active", "Inactive"] },
        { label: "Employee type", name: "employeeType", type: "select", required: true, options: ["Permanent", "Contract", "Intern", "Part-time"] },
      ],
    },
    {
      title: "Emergency contact",
      description: "A contact to reach in an emergency.",
      fields: [
        { label: "Full name", name: "emergencyName", required: true },
        { label: "Relationship", name: "emergencyRelationship", required: true },
        { label: "Phone", name: "emergencyPhone", type: "tel", required: true, maxLength: 20 },
        { label: "Email", name: "emergencyEmail", type: "email" },
        { label: "Address", name: "emergencyAddress", required: true },
        { label: "City", name: "emergencyCity", required: true },
      ],
    },
  ];
}

function EmployeeForm({ departments, employees, onCreate, onNavigate }) {
  const fields = useMemo(() => getEmployeeFormFields(departments, employees), [departments, employees]);
  const [values, setValues] = useState(() => Object.fromEntries(
    fields.flatMap((section) => section.fields.map((field) => [field.name, field.defaultValue ?? ""])),
  ));
  const [documents, setDocuments] = useState({});
  const [error, setError] = useState("");

  function updateField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
    setError("");
  }

  function chooseDocument(key, event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    const validExtension = ["pdf", "jpg", "jpeg", "png"].includes(extension);
    if ((!allowedDocumentTypes.has(file.type) && !validExtension) || file.size > maxDocumentSize) {
      setError(file.size > maxDocumentSize
        ? "Each document must be 5 MB or smaller."
        : "Upload a PDF, JPG, or PNG document.");
      event.target.value = "";
      return;
    }
    setDocuments((current) => ({ ...current, [key]: file.name }));
    setError("");
  }

  function submit(event) {
    event.preventDefault();
    const result = onCreate({
      ...values,
      departmentId: Number(values.departmentId),
      joined: values.startDate,
    });
    if (result?.error) {
      setError(result.error);
      return;
    }
    onNavigate("directory");
  }

  return (
    <>
      <header className="employee-page-heading employee-add-heading">
        <div>
          <p className="employee-breadcrumb">HRMS WORKSPACE <span>/</span> PEOPLE <span>/</span> ADD EMPLOYEE</p>
          <h1>Add Employee</h1>
          <p className="employee-page-description">Create a new employee record with personal, contact, and employment details.</p>
        </div>
        <div className="employee-heading-actions">
          <button className="button button-secondary" onClick={() => onNavigate("directory")} type="button">Cancel</button>
          <button className="button button-primary" form="employee-form" type="submit">Submit</button>
        </div>
      </header>

      <div className="employee-preview-warning" role="note">
        <span aria-hidden="true">i</span>
        <p><strong>Preview only.</strong> Form details and selected documents are not uploaded or saved to the HRMS database.</p>
      </div>

      <form className="employee-form" id="employee-form" onSubmit={submit}>
        {fields.map((section) => (
          <section aria-labelledby={`employee-section-${section.title}`} className="employee-form-section" key={section.title}>
            <div className="employee-form-section-heading">
              <h2 id={`employee-section-${section.title}`}>{section.title}</h2>
              <p>{section.description}</p>
            </div>
            <div className="employee-form-grid">
              {section.fields.map((field) => (
                <label className="employee-form-field" key={field.name}>
                  <span>{field.label}{field.required && <> <b>*</b></>}</span>
                  {field.type === "select" ? (
                    <select
                      autoComplete={field.autoComplete}
                      name={field.name}
                      onChange={updateField}
                      required={field.required}
                      value={values[field.name]}
                    >
                      <option value="">Select {field.label.toLowerCase()}</option>
                      {field.options.map((option) => {
                        const optionValue = typeof option === "string" ? option : option.value;
                        const optionLabel = typeof option === "string" ? option : option.label;
                        return <option key={optionValue} value={optionValue}>{optionLabel}</option>;
                      })}
                    </select>
                  ) : (
                    <input
                      autoComplete={field.autoComplete}
                      maxLength={field.maxLength}
                      name={field.name}
                      onChange={updateField}
                      required={field.required}
                      type={field.type ?? "text"}
                      value={values[field.name]}
                    />
                  )}
                </label>
              ))}
            </div>
          </section>
        ))}

        <section aria-labelledby="employee-documents-title" className="employee-form-section">
          <div className="employee-form-section-heading">
            <h2 id="employee-documents-title">Document upload</h2>
            <p>HR-only documents required for onboarding and compliance.</p>
          </div>
          <div className="employee-document-grid">
            {documentTypes.map(([key, title]) => (
              <label className="employee-upload-card" key={key}>
                <input accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => chooseDocument(key, event)} type="file" />
                <span aria-hidden="true" className="employee-upload-icon">↑</span>
                <strong>{documents[key] ? "Document selected" : `Upload ${title.toLowerCase()}`}</strong>
                <span>{documents[key] || "PDF, JPG, PNG · Max 5 MB"}</span>
              </label>
            ))}
          </div>
          <p className="employee-document-note">Selected files remain in this page only and are discarded when you leave. Do not use real identity, bank, or medical documents in this preview.</p>
        </section>

        {error && <p className="employee-form-error" role="alert">{error}</p>}
        <div className="employee-form-bottom-actions">
          <button className="button button-secondary" onClick={() => onNavigate("directory")} type="button">Cancel</button>
          <button className="button button-primary" type="submit">Create employee</button>
        </div>
      </form>
    </>
  );
}

export default function EmployeeWorkspace({
  activeView,
  departments,
  employees,
  notice,
  onCreate,
  onNavigate,
  onUpdate,
}) {
  if (activeView === "addEmployee") {
    return <EmployeeForm departments={departments} employees={employees} onCreate={onCreate} onNavigate={onNavigate} />;
  }

  return (
    <EmployeeDirectory
      activeView={activeView}
      departments={departments}
      employees={employees}
      notice={notice}
      onNavigate={onNavigate}
      onUpdate={onUpdate}
    />
  );
}

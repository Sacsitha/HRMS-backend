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

function ProfileCard({ title, badge, children, className = "" }) {
  return (
    <section className={`employee-profile-card ${className}`}>
      <header className="employee-profile-card-heading">
        <h2>{title}</h2>
        {badge && <span>{badge}</span>}
      </header>
      {children}
    </section>
  );
}

function ProfileDetails({ items }) {
  return (
    <dl className="employee-profile-details">
      {items.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>
      ))}
    </dl>
  );
}

function EmployeeProfilePage({
  activeRole,
  departments,
  employee,
  notice,
  onEdit,
  onNavigate,
}) {
  const [activeDocument, setActiveDocument] = useState(null);
  const values = getEditValues(employee);
  const department = departments.find((entry) => entry.id === employee.departmentId);

  return (
    <>
      <header className="employee-page-heading employee-profile-page-heading">
        <div>
          <p className="employee-breadcrumb">EMPLOYEE MANAGEMENT <span>/</span> EMPLOYEE PROFILE</p>
          <h1>Employee Profile</h1>
          <p className="employee-page-description">View employee information, employment records and documents.</p>
        </div>
        <div className="employee-heading-actions">
          <button className="button button-secondary" onClick={() => onNavigate("directory")} type="button">Back</button>
          <button className="button button-primary" onClick={() => onEdit(employee.id, "viewEmployee")} type="button">Edit Employee</button>
        </div>
      </header>

      <section aria-label="Employee summary" className="employee-profile-summary">
        <div className="employee-avatar employee-avatar-large">{initialsFor(employee.fullName)}</div>
        <div className="employee-profile-identity">
          <h2>{employee.fullName}</h2>
          <p>{employee.id} <span>·</span> {employee.jobTitle} <span>·</span> {department?.name ?? "Unassigned"}</p>
          <a href={`mailto:${employee.email}`}>{employee.email}</a>
        </div>
        <div className="employee-profile-status">
          <span className={`employee-status status-${employee.status.toLowerCase()}`}>{employee.status}</span>
          <span>Joined {displayDate(employee.joined)}</span>
        </div>
      </section>

      <div className="employee-edit-access-banner">
        <span aria-hidden="true">i</span>
        <p><strong>{activeRole} access · Jane Doe</strong><span>You may view this employee’s profile in this static preview. Role examples below are illustrative and do not enforce permissions.</span></p>
      </div>

      {notice && (
        <div className="notice notice-success" role="status">
          <span aria-hidden="true" className="notice-mark">✓</span>
          <div><strong>Save confirmation · preview state</strong><span>{notice} No changes were sent to the HRMS server.</span></div>
        </div>
      )}

      <div className="employee-profile-grid">
        <ProfileCard badge="Confidential" title="Personal details">
          <ProfileDetails items={[
            ["Full name", values.fullName],
            ["Date of birth", displayDate(values.dateOfBirth)],
            ["Gender", values.gender],
            ["National ID", values.nationalId],
            ["Nationality", values.nationality],
            ["Marital status", values.maritalStatus],
          ]} />
        </ProfileCard>

        <ProfileCard title="Contact information">
          <ProfileDetails items={[
            ["Work email", values.workEmail],
            ["Personal email", values.personalEmail],
            ["Mobile number", values.mobileNumber],
            ["City", values.city],
            ["Residential address", values.residentialAddress],
            ["Postal code", values.postalCode],
          ]} />
        </ProfileCard>

        <ProfileCard className="employee-profile-employment" title="Employment details">
          <ProfileDetails items={[
            ["Employee ID", employee.id],
            ["Department", department?.name],
            ["Job position", employee.jobTitle],
            ["Status", employee.status],
            ["Date joined", displayDate(employee.joined)],
            ["Employment type", values.employmentType],
            ["Reporting manager", values.reportingManager],
            ["Work location", values.workLocation],
          ]} />
        </ProfileCard>

        <ProfileCard title="Emergency contact">
          <ProfileDetails items={[
            ["Contact name", values.emergencyName],
            ["Relationship", values.relationship],
            ["Phone number", values.emergencyPhone],
            ["Alternative number", values.alternativePhone],
          ]} />
        </ProfileCard>

        <ProfileCard badge="2 files · HR access" title="Documents">
          <div className="employee-profile-documents">
            {editDocuments.map((document) => (
              <div className="employee-profile-document" key={document.id}>
                <span aria-hidden="true" className="employee-document-icon">↗</span>
                <div><strong>{document.name}</strong><span>PDF · {document.size} · Added 12 Feb 2023</span></div>
                <button className="dashboard-text-button" onClick={() => setActiveDocument(document)} type="button">View</button>
              </div>
            ))}
          </div>
        </ProfileCard>
      </div>

      <ProfileCard badge="Role-based visibility" className="employee-profile-access-scope" title="Access scope">
        <div className="employee-access-scope-grid">
          <div><span>HR Manager · Jane Doe</span><p>All employee records; personal data and add/edit access.</p></div>
          <div><span>Line Manager · Kasun Silva</span><p>Assigned-team work details only. Personal ID and documents are hidden.</p></div>
          <div><span>Employee · Nimal Perera</span><p>Own personal profile only. Other employees’ personal information is hidden.</p></div>
        </div>
        <p className="employee-access-scope-note">Visibility examples only. Server-side authorization must verify role, record ownership and team assignment; this static UI does not enforce access.</p>
      </ProfileCard>

      {activeDocument && (
        <div className="employee-dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setActiveDocument(null);
        }}>
          <section aria-labelledby="profile-document-title" aria-modal="true" className="employee-dialog" role="dialog">
            <div className="employee-dialog-heading">
              <div><h2 id="profile-document-title">{activeDocument.name}</h2><p>Document preview unavailable</p></div>
              <button aria-label="Close document preview" className="employee-dialog-close" onClick={() => setActiveDocument(null)} type="button">×</button>
            </div>
            <p className="employee-document-preview-note">This file is sample metadata only. Documents are not stored or accessible in this preview.</p>
          </section>
        </div>
      )}
    </>
  );
}

const editDocuments = [
  { id: "employment-contract", name: "Employment contract.pdf", size: "248 KB" },
  { id: "national-id", name: "National ID.pdf", size: "186 KB" },
];

function getEditValues(employee) {
  const isSampleEmployee = employee?.id === "EMP-001";
  return {
    fullName: employee?.fullName ?? "",
    dateOfBirth: isSampleEmployee ? "1995-05-18" : "1992-06-12",
    gender: "Male",
    nationalId: isSampleEmployee ? "199513900456" : "199206120456",
    nationality: "Sri Lankan",
    maritalStatus: "Married",
    workEmail: employee?.email ?? "",
    personalEmail: isSampleEmployee ? "nimal.perera@gmail.com" : employee?.email ?? "",
    mobileNumber: employee?.phone || "",
    residentialAddress: "42 Temple Road, Nugegoda",
    city: "Colombo",
    postalCode: "10250",
    departmentId: String(employee?.departmentId ?? ""),
    position: employee?.jobTitle || "",
    dateJoined: employee?.joined || "2023-02-12",
    employmentType: "Full-time · Permanent",
    status: employee?.status ?? "Active",
    reportingManager: "Kasun Silva",
    workLocation: "Colombo · Hybrid",
    company: "HRMS Lanka",
    emergencyName: "Ama Perera",
    relationship: "Spouse",
    emergencyPhone: "+94 71 234 5678",
    alternativePhone: "+94 11 282 4581",
  };
}

function normalizeSriLankaMobile(value) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  let internationalNumber = compact;
  if (/^0?7\d{8}$/.test(compact)) {
    internationalNumber = `+94${compact.startsWith("0") ? compact.slice(1) : compact}`;
  }
  if (!/^\+947\d{8}$/.test(internationalNumber)) return null;
  const nationalNumber = internationalNumber.slice(3);
  return `+94 ${nationalNumber.slice(0, 2)} ${nationalNumber.slice(2, 5)} ${nationalNumber.slice(5)}`;
}

function isValidSriLankaContactNumber(value) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  return /^(?:0\d{9}|\+94\d{9})$/.test(compact);
}

function EditField({
  error,
  hint,
  label,
  name,
  onChange,
  options,
  readOnly = false,
  required = false,
  type = "text",
  value,
}) {
  const className = `employee-form-field employee-edit-field${error ? " has-error" : ""}${readOnly ? " is-readonly" : ""}`;
  return (
    <label className={className}>
      <span>{label}{required && <> <b>*</b></>}</span>
      {options ? (
        <select name={name} onChange={onChange} required={required} value={value}>
          {options.map((option) => {
            const optionValue = typeof option === "string" ? option : option.value;
            const optionLabel = typeof option === "string" ? option : option.label;
            return <option key={optionValue} value={optionValue}>{optionLabel}</option>;
          })}
        </select>
      ) : (
        <input maxLength={name === "nationalId" ? 12 : undefined} name={name} onChange={onChange} readOnly={readOnly} required={required} type={type} value={value} />
      )}
      {readOnly && <span aria-hidden="true" className="employee-readonly-mark">⌑</span>}
      {hint && <small className="employee-field-hint">{hint}</small>}
      {error && <small className="employee-inline-error" role="alert">{error}</small>}
    </label>
  );
}

function EditSection({ children, index, title, confidential = false }) {
  return (
    <section aria-labelledby={`edit-employee-${index}`} className="employee-form-section employee-edit-section">
      <div className="employee-form-section-heading employee-edit-section-heading">
        <div><h2 id={`edit-employee-${index}`}>{title}</h2></div>
        <span>{String(index).padStart(2, "0")} / 05{confidential ? " · Confidential" : ""}</span>
      </div>
      {children}
    </section>
  );
}

function EditEmployeeForm({ activeRole, employee, departments, positions, returnView, onNavigate, onUpdate }) {
  const initialValues = useMemo(() => getEditValues(employee), [employee]);
  const [values, setValues] = useState(initialValues);
  const [documents, setDocuments] = useState(editDocuments);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const currentPositions = positions.filter((position) => String(position.departmentId) === values.departmentId);
  const isDirty = JSON.stringify(values) !== JSON.stringify(initialValues)
    || JSON.stringify(documents) !== JSON.stringify(editDocuments);

  function updateField(event) {
    const { name, value } = event.target;
    setValues((current) => {
      if (name !== "departmentId") return { ...current, [name]: value };
      const nextPositions = positions.filter((position) => String(position.departmentId) === value);
      return { ...current, departmentId: value, position: nextPositions[0]?.name ?? "" };
    });
    setErrors((current) => ({ ...current, [name]: "" }));
    setFormError("");
    setConfirmDiscard(false);
  }

  function updateDocument(index, event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    const validType = allowedDocumentTypes.has(file.type)
      || ["pdf", "jpg", "jpeg", "png"].includes(extension);
    if (!validType || file.size > maxDocumentSize) {
      setFormError(file.size > maxDocumentSize
        ? "Each document must be 5 MB or smaller."
        : "Upload a PDF, JPG, or PNG document.");
      event.target.value = "";
      return;
    }
    setDocuments((current) => current.map((document, documentIndex) => (
      index === documentIndex
        ? { id: document.id, name: file.name, size: `${Math.max(1, Math.round(file.size / 1024))} KB` }
        : document
    )));
    setFormError("");
    setConfirmDiscard(false);
  }

  function addDocument(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    const validType = allowedDocumentTypes.has(file.type)
      || ["pdf", "jpg", "jpeg", "png"].includes(extension);
    if (!validType || file.size > maxDocumentSize) {
      setFormError(file.size > maxDocumentSize
        ? "Each document must be 5 MB or smaller."
        : "Upload a PDF, JPG, or PNG document.");
      event.target.value = "";
      return;
    }
    setDocuments((current) => [
      ...current,
      { id: `document-${Date.now()}`, name: file.name, size: `${Math.max(1, Math.round(file.size / 1024))} KB` },
    ]);
    setFormError("");
    setConfirmDiscard(false);
    event.target.value = "";
  }

  function handleCancel() {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onNavigate(returnView);
  }

  function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    const mobileNumber = normalizeSriLankaMobile(values.mobileNumber);
    const emergencyNumber = normalizeSriLankaMobile(values.emergencyPhone);
    const hasAlternativeNumber = values.alternativePhone.trim().length > 0;
    if (!mobileNumber) nextErrors.mobileNumber = "Incomplete number. Use +94 77 123 4567.";
    if (!/^(?:\d{12}|\d{9}[vVxX])$/.test(values.nationalId.trim())) {
      nextErrors.nationalId = "Enter 12 digits or 9 digits followed by V / X.";
    }
    if (!emergencyNumber) nextErrors.emergencyPhone = "Enter a valid Sri Lankan mobile number.";
    if (hasAlternativeNumber && !isValidSriLankaContactNumber(values.alternativePhone)) {
      nextErrors.alternativePhone = "Enter a valid Sri Lankan contact number.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError("Check the highlighted fields before saving.");
      return;
    }

    const result = onUpdate(employee.id, {
      fullName: values.fullName,
      email: values.workEmail,
      phone: mobileNumber,
      departmentId: Number(values.departmentId),
      jobTitle: values.position,
      joined: values.dateJoined,
      status: values.status,
    });
    if (result?.error) {
      setFormError(result.error);
      return;
    }
    onNavigate(returnView);
  }

  if (!employee) {
    return (
      <section className="placeholder panel">
        <p className="eyebrow">EMPLOYEE DIRECTORY</p>
        <h1>Employee not found</h1>
        <button className="button button-primary" onClick={() => onNavigate("directory")} type="button">Return to directory</button>
      </section>
    );
  }

  const departmentOptions = departments.map((department) => ({
    value: String(department.id),
    label: department.name,
  }));
  const positionOptions = [
    ...currentPositions.map((position) => ({ value: position.name, label: position.name })),
    ...(values.position && !currentPositions.some((position) => position.name === values.position)
      ? [{ value: values.position, label: values.position }]
      : []),
  ];

  return (
    <>
      <header className="employee-page-heading employee-edit-page-heading">
        <div>
          <p className="employee-breadcrumb">EMPLOYEE MANAGEMENT <span>/</span> EDIT EMPLOYEE</p>
          <h1>Edit Employee</h1>
          <p className="employee-page-description">{employee.fullName} · {employee.id} · {departments.find((department) => department.id === employee.departmentId)?.name ?? "Unassigned"}</p>
        </div>
        <div className="employee-heading-actions">
          <button className="button button-secondary" onClick={handleCancel} type="button">Cancel</button>
          <button className="button button-primary" form="edit-employee-form" type="submit">Save Changes</button>
        </div>
      </header>

      <div className="employee-edit-access-banner">
        <span aria-hidden="true">i</span>
        <p><strong>{activeRole} · Edit preview</strong><span>Update this employee’s personal and work information. Fields marked * are required. Employee ID is read-only.</span></p>
      </div>

      {formError && (
        <div aria-live="polite" className="employee-edit-validation">
          <span aria-hidden="true">!</span>
          <p><strong>Validation required · Check the highlighted fields</strong><span>{formError}</span></p>
        </div>
      )}

      <form className="employee-edit-form" id="edit-employee-form" onSubmit={handleSubmit}>
        <EditSection index={1} title="Personal details" confidential>
          <div className="employee-edit-grid">
            <EditField label="Full name" name="fullName" onChange={updateField} required value={values.fullName} />
            <EditField label="Date of birth" name="dateOfBirth" onChange={updateField} required type="date" value={values.dateOfBirth} />
            <EditField label="Gender" name="gender" onChange={updateField} options={["Female", "Male", "Non-binary", "Prefer not to say"]} value={values.gender} />
            <EditField error={errors.nationalId} hint="12 digits or 9 digits followed by V / X." label="National ID" name="nationalId" onChange={updateField} required value={values.nationalId} />
            <EditField label="Nationality" name="nationality" onChange={updateField} options={["Sri Lankan", "Indian", "Other"]} value={values.nationality} />
            <EditField label="Marital status" name="maritalStatus" onChange={updateField} options={["Single", "Married", "Divorced", "Widowed", "Prefer not to say"]} value={values.maritalStatus} />
          </div>
        </EditSection>

        <EditSection index={2} title="Contact information">
          <div className="employee-edit-grid">
            <EditField label="Work email" name="workEmail" onChange={updateField} required type="email" value={values.workEmail} />
            <EditField label="Personal email" name="personalEmail" onChange={updateField} type="email" value={values.personalEmail} />
            <EditField error={errors.mobileNumber} hint={errors.mobileNumber ? "" : "Must be unique within the organization."} label="Mobile number" name="mobileNumber" onChange={updateField} required type="tel" value={values.mobileNumber} />
            <EditField label="Residential address" name="residentialAddress" onChange={updateField} required value={values.residentialAddress} />
            <EditField label="City" name="city" onChange={updateField} required value={values.city} />
            <EditField label="Postal code" name="postalCode" onChange={updateField} required value={values.postalCode} />
          </div>
        </EditSection>

        <EditSection index={3} title="Employment details">
          <div className="employee-edit-grid">
            <EditField label="Employee ID · Read-only" name="employeeId" onChange={() => {}} readOnly value={employee.id} />
            <EditField label="Department" name="departmentId" onChange={updateField} options={departmentOptions} required value={values.departmentId} />
            <EditField label="Job position" name="position" onChange={updateField} options={positionOptions} required value={values.position} />
            <EditField label="Date joined" name="dateJoined" onChange={updateField} required type="date" value={values.dateJoined} />
            <EditField label="Employment type" name="employmentType" onChange={updateField} options={["Full-time · Permanent", "Part-time · Permanent", "Contract", "Intern"]} required value={values.employmentType} />
            <EditField label="Status" name="status" onChange={updateField} options={["Active", "Inactive"]} required value={values.status} />
            <EditField label="Reporting manager" name="reportingManager" onChange={updateField} options={["Kasun Silva", "Jane Doe", "No manager"]} required value={values.reportingManager} />
            <EditField label="Work location" name="workLocation" onChange={updateField} options={["Colombo · Hybrid", "Colombo · On-site", "Remote"]} value={values.workLocation} />
            <EditField label="Company" name="company" onChange={updateField} value={values.company} />
          </div>
        </EditSection>

        <EditSection index={4} title="Emergency contact" confidential>
          <div className="employee-edit-grid">
            <EditField label="Contact name" name="emergencyName" onChange={updateField} required value={values.emergencyName} />
            <EditField label="Relationship" name="relationship" onChange={updateField} options={["Spouse", "Parent", "Sibling", "Child", "Other"]} required value={values.relationship} />
            <EditField error={errors.emergencyPhone} label="Phone number" name="emergencyPhone" onChange={updateField} required type="tel" value={values.emergencyPhone} />
            <div className="employee-edit-full-width">
              <EditField error={errors.alternativePhone} hint="Optional · Include the country code." label="Alternative number" name="alternativePhone" onChange={updateField} type="tel" value={values.alternativePhone} />
            </div>
          </div>
        </EditSection>

        <EditSection index={5} title="Documents">
          <div className="employee-edit-document-list">
            {documents.map((document, index) => (
              <div className="employee-edit-document-row" key={document.id}>
                <span aria-hidden="true" className="employee-document-icon">↗</span>
                <div><strong>{document.name}</strong><span>PDF · {document.size}</span></div>
                <label className="employee-replace-document">Replace<input accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => updateDocument(index, event)} type="file" /></label>
              </div>
            ))}
          </div>
          <div className="employee-document-actions">
            <p>PDF, JPG or PNG · Maximum 5 MB per file · Documents remain confidential.</p>
            <label className="button button-secondary employee-upload-document">
              <input accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={addDocument} type="file" />
              Upload Document
            </label>
          </div>
        </EditSection>

        {formError && <p className="employee-form-error" role="alert">{formError}</p>}

        <div className="employee-edit-bottom-actions">
          <p>Changes are held in this browser preview and are not submitted to the HRMS database.</p>
          <div>
            <button className="button button-secondary" onClick={handleCancel} type="button">Cancel</button>
            <button className="button button-primary" type="submit">Save Changes</button>
          </div>
        </div>
      </form>

      {confirmDiscard && (
        <section aria-label="Confirm discard changes" className="employee-discard-warning" role="alert">
          <div><strong>Discard changes?</strong><span>Your unsaved edits will be lost. Keep editing to return to the form, or discard changes to return to the directory.</span></div>
          <div>
            <button className="button button-secondary" onClick={() => setConfirmDiscard(false)} type="button">Keep Editing</button>
            <button className="button button-danger" onClick={() => onNavigate(returnView)} type="button">Discard Changes</button>
          </div>
        </section>
      )}
      <p className="employee-permission-note">HR-only edit view. Backend authorization is required; this static preview does not enforce permissions.</p>
    </>
  );
}

function EmployeeDirectory({
  activeView,
  departments,
  employees,
  notice,
  onEdit,
  onNavigate,
  onView,
}) {
  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(() => Math.max(1, Math.ceil(employees.length / pageSize)));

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
                        <button aria-label={`View ${employee.fullName}`} className="employee-icon-button" onClick={() => onView(employee.id)} type="button"><EyeIcon /></button>
                        <button aria-label={`Edit ${employee.fullName}`} className="employee-icon-button" onClick={() => onEdit(employee.id)} type="button"><EditIcon /></button>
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
  activeRole,
  activeView,
  departments,
  editReturnView,
  employees,
  selectedEmployeeId,
  notice,
  onCreate,
  onEdit,
  onNavigate,
  onUpdate,
  onView,
  positions,
}) {
  if (activeView === "addEmployee") {
    return <EmployeeForm departments={departments} employees={employees} onCreate={onCreate} onNavigate={onNavigate} />;
  }
  if (activeView === "viewEmployee") {
    const employee = employees.find((entry) => entry.id === selectedEmployeeId);
    if (!employee) {
      return (
        <section className="placeholder panel">
          <p className="eyebrow">EMPLOYEE DIRECTORY</p>
          <h1>Employee not found</h1>
          <button className="button button-primary" onClick={() => onNavigate("directory")} type="button">Return to directory</button>
        </section>
      );
    }
    return (
      <EmployeeProfilePage
        activeRole={activeRole}
        departments={departments}
        employee={employee}
        notice={notice}
        onEdit={onEdit}
        onNavigate={onNavigate}
      />
    );
  }
  if (activeView === "editEmployee") {
    const employee = employees.find((entry) => entry.id === selectedEmployeeId);
    return employee
      ? <EditEmployeeForm key={employee.id} activeRole={activeRole} employee={employee} departments={departments} positions={positions} returnView={editReturnView} onNavigate={onNavigate} onUpdate={onUpdate} />
      : <EditEmployeeForm activeRole={activeRole} employee={null} departments={departments} positions={positions} returnView={editReturnView} onNavigate={onNavigate} onUpdate={onUpdate} />;
  }

  return (
    <EmployeeDirectory
      activeView={activeView}
      departments={departments}
      employees={employees}
      notice={notice}
      onEdit={onEdit}
      onNavigate={onNavigate}
      onView={onView}
    />
  );
}

import { useMemo, useState } from "react";
import DeleteConfirmationDialog from "./DeleteConfirmationDialog.jsx";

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
  // Prefix formula-like values so exported employee data cannot execute as a spreadsheet formula.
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

function EmployeeTabs({ activeRole, activeView, onNavigate }) {
  const visibleTabs = activeRole === "Department Manager" ? employeeTabs.slice(0, 1) : employeeTabs;
  return (
    <nav aria-label="Employee workspace" className="employee-tabs">
      {visibleTabs.map(([label, view]) => (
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
  noticeIsError,
  onDownload,
  onEdit,
  onNavigate,
}) {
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
        <p><strong>{activeRole} access</strong><span>Profile and document access is checked by the authenticated HRMS API.</span></p>
      </div>

      {notice && (
        <div className={`notice ${noticeIsError ? "notice-error" : "notice-success"}`} role={noticeIsError ? "alert" : "status"}>
          <span aria-hidden="true" className="notice-mark">{noticeIsError ? "!" : "✓"}</span>
          <div><strong>{noticeIsError ? "Request needs attention" : "Saved to HRMS"}</strong><span>{notice}</span></div>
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
            ["Alternative number", values.emergencyAlternativePhone],
          ]} />
        </ProfileCard>

        <ProfileCard badge={`${employee.documents?.length ?? 0} files · HR access`} title="Documents">
          <div className="employee-profile-documents">
            {(employee.documents ?? []).map((document) => (
              <div className="employee-profile-document" key={document.id}>
                <span aria-hidden="true" className="employee-document-icon">↗</span>
                <div><strong>{document.name}</strong><span>{document.mimeType} · {document.size}</span></div>
                <button className="dashboard-text-button" onClick={() => onDownload(employee, document)} type="button">Download</button>
              </div>
            ))}
            {!(employee.documents ?? []).length && <p className="employee-document-preview-note">No employee documents have been uploaded.</p>}
          </div>
        </ProfileCard>
      </div>

      <ProfileCard badge="Role-based visibility" className="employee-profile-access-scope" title="Access scope">
        <div className="employee-access-scope-grid">
          <div><span>Authenticated HR roles</span><p>Cross-employee access is granted only by server-side role and permission checks.</p></div>
          <div><span>Employee account</span><p>Employees may access their own permitted records; other employee records are restricted.</p></div>
        </div>
        <p className="employee-access-scope-note">The API remains the authority for record ownership and access permissions.</p>
      </ProfileCard>
    </>
  );
}

function getEditValues(employee) {
  return {
    fullName: employee?.fullName ?? "",
    dateOfBirth: employee?.dateOfBirth ?? "",
    gender: employee?.gender ?? "",
    nationalId: employee?.nationalId ?? "",
    nationality: employee?.nationality ?? "",
    maritalStatus: employee?.maritalStatus ?? "",
    workEmail: employee?.email ?? "",
    personalEmail: employee?.personalEmail ?? "",
    mobileNumber: employee?.phone || "",
    employeeAlternativePhone: employee?.employeeAlternativePhone ?? "",
    residentialAddress: employee?.residentialAddress ?? "",
    city: employee?.city ?? "",
    country: employee?.country ?? "",
    postalCode: employee?.postalCode ?? "",
    departmentId: String(employee?.departmentId ?? ""),
    positionId: String(employee?.positionId ?? ""),
    dateJoined: employee?.joined ?? "",
    employmentType: employee?.employmentType ?? "",
    status: employee?.status ?? "Active",
    reportingManager: employee?.managerName ?? "",
    workLocation: employee?.workLocation ?? "",
    company: employee?.companyName ?? "",
    emergencyName: employee?.emergencyName ?? "",
    relationship: employee?.relationship ?? "",
    emergencyPhone: employee?.emergencyPhone ?? "",
    emergencyEmail: employee?.emergencyEmail ?? "",
    emergencyAddress: employee?.emergencyAddress ?? "",
    emergencyCity: employee?.emergencyCity ?? "",
    emergencyAlternativePhone: employee?.emergencyAlternativePhone ?? "",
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
  disabled = false,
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
        <select disabled={disabled} name={name} onChange={onChange} required={required} value={value}>
          {options.map((option) => {
            const optionValue = typeof option === "string" ? option : option.value;
            const optionLabel = typeof option === "string" ? option : option.label;
            return <option key={optionValue} value={optionValue}>{optionLabel}</option>;
          })}
        </select>
      ) : (
        <input disabled={disabled} maxLength={name === "nationalId" ? 12 : undefined} name={name} onChange={onChange} readOnly={readOnly} required={required} type={type} value={value} />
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
  const [documents, setDocuments] = useState(() => employee?.documents ?? []);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [saving, setSaving] = useState(false);

  const currentPositions = positions.filter((position) => String(position.departmentId) === values.departmentId);
  const isDirty = JSON.stringify(values) !== JSON.stringify(initialValues)
    || documents.some((document) => Boolean(document.file));

  function updateField(event) {
    const { name, value } = event.target;
    setValues((current) => {
      if (name !== "departmentId") return { ...current, [name]: value };
      const nextPositions = positions.filter((position) => String(position.departmentId) === value);
      return { ...current, departmentId: value, positionId: String(nextPositions[0]?.id ?? "") };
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
        ? { ...document, file, name: file.name, size: `${Math.max(1, Math.round(file.size / 1024))} KB` }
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
      { id: `document-${Date.now()}`, file, name: file.name, size: `${Math.max(1, Math.round(file.size / 1024))} KB` },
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

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    const mobileNumber = normalizeSriLankaMobile(values.mobileNumber);
    const emergencyNumber = normalizeSriLankaMobile(values.emergencyPhone);
    const hasAlternativeNumber = values.emergencyAlternativePhone.trim().length > 0;
    const hasEmployeeAlternativeNumber = values.employeeAlternativePhone.trim().length > 0;
    if (!mobileNumber) nextErrors.mobileNumber = "Incomplete number. Use +94 77 123 4567.";
    if (!/^(?:\d{12}|\d{9}[vVxX])$/.test(values.nationalId.trim())) {
      nextErrors.nationalId = "Enter 12 digits or 9 digits followed by V / X.";
    }
    if (!emergencyNumber) nextErrors.emergencyPhone = "Enter a valid Sri Lankan mobile number.";
    if (hasAlternativeNumber && !isValidSriLankaContactNumber(values.emergencyAlternativePhone)) {
      nextErrors.emergencyAlternativePhone = "Enter a valid Sri Lankan contact number.";
    }
    if (hasEmployeeAlternativeNumber && !isValidSriLankaContactNumber(values.employeeAlternativePhone)) {
      nextErrors.employeeAlternativePhone = "Enter a valid Sri Lankan contact number.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError("Check the highlighted fields before saving.");
      return;
    }

    setSaving(true);
    try {
      const result = await onUpdate(employee.id, {
      fullName: values.fullName,
      email: values.workEmail,
      phone: mobileNumber,
      dateOfBirth: values.dateOfBirth,
      gender: values.gender,
      nationalId: values.nationalId,
      nationality: values.nationality,
      maritalStatus: values.maritalStatus,
      personalEmail: values.personalEmail,
      residentialAddress: values.residentialAddress,
      city: values.city,
      country: values.country,
      postalCode: values.postalCode,
      employeeAlternativePhone: values.employeeAlternativePhone,
      departmentId: Number(values.departmentId),
      positionId: Number(values.positionId),
      startDate: values.dateJoined,
      employmentType: values.employmentType,
      reportingManager: values.reportingManager,
      workLocation: values.workLocation,
      company: values.company,
      emergencyName: values.emergencyName,
      relationship: values.relationship,
      emergencyPhone: emergencyNumber,
      emergencyEmail: values.emergencyEmail,
      emergencyAddress: values.emergencyAddress,
      emergencyCity: values.emergencyCity,
      emergencyAlternativePhone: values.emergencyAlternativePhone,
      documents,
      });
      if (result?.error) {
        setFormError(result.error);
        setSaving(false);
        return;
      }
      onNavigate(returnView);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Unable to save employee changes.");
      setSaving(false);
    }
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
    ...currentPositions.map((position) => ({ value: String(position.id), label: position.name })),
    ...(values.positionId && !currentPositions.some((position) => String(position.id) === values.positionId)
      ? [{ value: values.positionId, label: employee.jobTitle }]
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
          <button className="button button-primary" disabled={saving} form="edit-employee-form" type="submit">{saving ? "Saving..." : "Save Changes"}</button>
        </div>
      </header>

      <div className="employee-edit-access-banner">
        <span aria-hidden="true">i</span>
        <p><strong>{activeRole} · Employee management</strong><span>Changes are validated and saved through the HRMS API. Employee ID is generated by the server.</span></p>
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
            <EditField label="Country" name="country" onChange={updateField} required value={values.country} />
            <EditField label="Postal code" name="postalCode" onChange={updateField} required value={values.postalCode} />
            <EditField error={errors.employeeAlternativePhone} label="Alternative number" name="employeeAlternativePhone" onChange={updateField} type="tel" value={values.employeeAlternativePhone} />
          </div>
        </EditSection>

        <EditSection index={3} title="Employment details">
          <div className="employee-edit-grid">
            <EditField label="Employee ID · Read-only" name="employeeId" onChange={() => {}} readOnly value={employee.id} />
            <EditField label="Department" name="departmentId" onChange={updateField} options={departmentOptions} required value={values.departmentId} />
            <EditField label="Job position" name="positionId" onChange={updateField} options={positionOptions} required value={values.positionId} />
            <EditField label="Date joined" name="dateJoined" onChange={updateField} required type="date" value={values.dateJoined} />
            <EditField label="Employment type" name="employmentType" onChange={updateField} options={["Permanent", "Part-time", "Contract", "Intern"]} required value={values.employmentType} />
            <EditField disabled hint="Use the offboarding/reactivation workflow to change employment status." label="Status" name="status" onChange={() => {}} options={["Active", "Inactive"]} required value={values.status} />
            <EditField label="Reporting manager" name="reportingManager" onChange={updateField} required value={values.reportingManager} />
            <EditField label="Work location" name="workLocation" onChange={updateField} value={values.workLocation} />
            <EditField label="Company" name="company" onChange={updateField} value={values.company} />
          </div>
        </EditSection>

        <EditSection index={4} title="Emergency contact" confidential>
          <div className="employee-edit-grid">
            <EditField label="Contact name" name="emergencyName" onChange={updateField} required value={values.emergencyName} />
            <EditField label="Relationship" name="relationship" onChange={updateField} options={["Spouse", "Parent", "Sibling", "Child", "Other"]} required value={values.relationship} />
            <EditField error={errors.emergencyPhone} label="Phone number" name="emergencyPhone" onChange={updateField} required type="tel" value={values.emergencyPhone} />
            <EditField label="Email" name="emergencyEmail" onChange={updateField} type="email" value={values.emergencyEmail} />
            <EditField label="Address" name="emergencyAddress" onChange={updateField} required value={values.emergencyAddress} />
            <EditField label="City" name="emergencyCity" onChange={updateField} required value={values.emergencyCity} />
            <div className="employee-edit-full-width">
              <EditField error={errors.emergencyAlternativePhone} hint="Optional · Include the country code." label="Alternative number" name="emergencyAlternativePhone" onChange={updateField} type="tel" value={values.emergencyAlternativePhone} />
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
          <p>Changes are submitted to the HRMS database after validation.</p>
          <div>
            <button className="button button-secondary" disabled={saving} onClick={handleCancel} type="button">Cancel</button>
            <button className="button button-primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save Changes"}</button>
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
      <p className="employee-permission-note">Sensitive profile, employment, contact, and document access is authorized by the backend.</p>
    </>
  );
}

function EmployeeDirectory({
  activeRole,
  activeView,
  departments,
  employees,
  notice,
  noticeIsError,
  onEdit,
  onDelete,
  onNavigate,
  onView,
}) {
  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(() => Math.max(1, Math.ceil(employees.length / pageSize)));
  const [employeeToDelete, setEmployeeToDelete] = useState(null);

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
          <p className="employee-page-description">{activeRole === "Department Manager" ? "View and edit employees assigned to you." : "Manage employee records, departments, and job positions."}</p>
        </div>
        <div className="employee-heading-actions">
          <button className="button button-secondary" onClick={() => exportEmployees(filteredEmployees, departments)} type="button">Export CSV</button>
          {activeRole !== "Department Manager" && (
            <button className="button button-primary" onClick={() => onNavigate("addEmployee")} type="button"><span aria-hidden="true">+</span> Add Employee</button>
          )}
        </div>
      </header>

      <section aria-label="Employee directory" className="employee-directory-panel">
        <EmployeeTabs activeRole={activeRole} activeView={activeView} onNavigate={onNavigate} />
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
                    <td>{department?.name ?? employee.departmentName ?? "Unassigned"}</td>
                    <td>{employee.jobTitle}</td>
                    <td>{displayDate(employee.joined)}</td>
                    <td><span className={`employee-status status-${employee.status.toLowerCase()}`}>{employee.status}</span></td>
                    <td>
                      <div className="employee-row-actions">
                        <button aria-label={`View ${employee.fullName}`} className="employee-icon-button" onClick={() => onView(employee.id)} type="button"><EyeIcon /></button>
                        <button aria-label={`Edit ${employee.fullName}`} className="employee-icon-button" onClick={() => onEdit(employee.id)} type="button"><EditIcon /></button>
                        {["HR Manager", "System Administrator"].includes(activeRole) && (
                          <button
                            aria-label={`Delete ${employee.fullName}`}
                            className="text-button delete-row-button"
                            onClick={() => setEmployeeToDelete(employee)}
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

      {notice && <div className={`notice ${noticeIsError ? "notice-error" : "notice-success"}`} role={noticeIsError ? "alert" : "status"}><span aria-hidden="true" className="notice-mark">{noticeIsError ? "!" : "✓"}</span><div><strong>{notice}</strong><span>{noticeIsError ? "Check the employee record before retrying." : "Changes are saved through the HRMS API."}</span></div></div>}
      {employeeToDelete && (
        <DeleteConfirmationDialog
          entityName={employeeToDelete.fullName}
          entityType="employee"
          onCancel={() => setEmployeeToDelete(null)}
          onConfirm={async (reason) => {
            const result = await onDelete(employeeToDelete.id, reason);
            if (!result?.error) setEmployeeToDelete(null);
            return result;
          }}
        />
      )}
    </>
  );
}

function getEmployeeFormFields(departments, positions) {
  return [
    {
      title: "Personal details",
      description: "Required for employee directory and HR records.",
      fields: [
        { label: "Full name", name: "fullName", required: true, autoComplete: "name" },
        { label: "NIC / ID number", name: "nationalId", required: true, maxLength: 12 },
        { label: "Date of birth", name: "dateOfBirth", type: "date", required: true },
        { label: "Gender", name: "gender", type: "select", required: true, options: ["Female", "Male", "Non-binary", "Prefer not to say"] },
        { label: "Nationality", name: "nationality", required: true },
        { label: "Marital status", name: "maritalStatus", type: "select", required: true, options: ["Single", "Married", "Divorced", "Widowed", "Prefer not to say"] },
      ],
    },
    {
      title: "Contact information",
      description: "Primary details for employee communication and payroll notifications.",
      fields: [
        { label: "Email", name: "email", type: "email", required: true, autoComplete: "email" },
        { label: "Phone", name: "phone", type: "tel", required: true, autoComplete: "tel", maxLength: 20 },
        { label: "Personal email", name: "personalEmail", type: "email" },
        { label: "Address", name: "address", required: true, autoComplete: "street-address" },
        { label: "City", name: "city", required: true, autoComplete: "address-level2" },
        { label: "Country", name: "country", required: true, autoComplete: "country-name" },
        { label: "ZIP code", name: "zipCode", required: true, maxLength: 16, autoComplete: "postal-code" },
        { label: "Alternative phone", name: "employeeAlternativePhone", type: "tel", maxLength: 30 },
      ],
    },
    {
      title: "Employment details",
      description: "Core employment information used for directory and role-based access.",
      fields: [
        { label: "Department", name: "departmentId", type: "select", required: true, options: departments.map((department) => ({ value: String(department.id), label: department.name })) },
        { label: "Job title", name: "positionId", type: "select", required: true, options: positions.map((position) => ({ value: String(position.id), label: position.name })) },
        { label: "Start date", name: "startDate", type: "date", required: true },
        { label: "Manager", name: "manager", required: true },
        { label: "Employee type", name: "employeeType", type: "select", required: true, options: ["Permanent", "Contract", "Intern", "Part-time"] },
        { label: "Work location", name: "workLocation" },
        { label: "Company", name: "company" },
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
        { label: "Alternative phone", name: "emergencyAlternativePhone", type: "tel", maxLength: 30 },
      ],
    },
  ];
}

function EmployeeForm({ departments, positions, onCreate, onNavigate }) {
  const fields = useMemo(() => getEmployeeFormFields(departments, positions), [departments, positions]);
  const [values, setValues] = useState(() => Object.fromEntries(
    fields.flatMap((section) => section.fields.map((field) => [field.name, field.defaultValue ?? ""])),
  ));
  const [documents, setDocuments] = useState({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function updateField(event) {
    const { name, value } = event.target;
    setValues((current) => name === "departmentId"
      ? {
          ...current,
          departmentId: value,
          positionId: positions.find((position) => String(position.departmentId) === value)?.id?.toString() ?? "",
        }
      : { ...current, [name]: value });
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
    setDocuments((current) => ({ ...current, [key]: file }));
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const result = await onCreate({ ...values, documents });
      if (result?.error) {
        setError(result.error);
        return;
      }
      onNavigate("directory");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create the employee.");
    } finally {
      setSubmitting(false);
    }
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
          <button className="button button-primary" disabled={submitting} form="employee-form" type="submit">{submitting ? "Creating..." : "Submit"}</button>
        </div>
      </header>

      <div className="employee-preview-warning" role="note">
        <span aria-hidden="true">i</span>
        <p><strong>Account setup.</strong> Employee ID is generated by the server, the Employee role is assigned by default, and a password setup link is emailed after creation.</p>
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
                      {(field.name === "positionId"
                        ? positions.filter((position) => String(position.departmentId) === String(values.departmentId))
                          .map((position) => ({ value: String(position.id), label: position.name }))
                        : field.options).map((option) => {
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
                <span>{documents[key]?.name || "PDF, JPG, PNG · Max 5 MB"}</span>
              </label>
            ))}
          </div>
          <p className="employee-document-note">Files are uploaded to the employee’s private document store after the profile is created.</p>
        </section>

        {error && <p className="employee-form-error" role="alert">{error}</p>}
        <div className="employee-form-bottom-actions">
          <button className="button button-secondary" onClick={() => onNavigate("directory")} type="button">Cancel</button>
          <button className="button button-primary" disabled={submitting} type="submit">{submitting ? "Creating..." : "Create employee"}</button>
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
  noticeIsError,
  onCreate,
  onDelete,
  onDownload,
  onEdit,
  onNavigate,
  onUpdate,
  onView,
  positions,
}) {
  if (activeView === "addEmployee") {
    return <EmployeeForm departments={departments} positions={positions} onCreate={onCreate} onNavigate={onNavigate} />;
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
        noticeIsError={noticeIsError}
        onDownload={onDownload}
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
      activeRole={activeRole}
      activeView={activeView}
      departments={departments}
      employees={employees}
      notice={notice}
      noticeIsError={noticeIsError}
      onEdit={onEdit}
      onDelete={onDelete}
      onNavigate={onNavigate}
      onView={onView}
    />
  );
}

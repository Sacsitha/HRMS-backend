import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../api.js";

const STORAGE_KEY = "hrms-employee-settings";
const MAX_PHOTO_SIZE = 2 * 1024 * 1024;
const MAX_SOURCE_PHOTO_SIZE = 5 * 1024 * 1024;
const MAX_PHOTO_DIMENSION = 512;

const defaultSettings = {
  theme: "light",
  language: "en",
  photo: "",
  notifications: {
    leaveApproval: true,
    attendanceReminders: true,
    payroll: true,
    announcements: false,
  },
};

const notificationOptions = [
  ["leaveApproval", "Leave approval notifications", "Updates when a leave request is reviewed."],
  ["attendanceReminders", "Attendance reminders", "Reminders to check in and out on time."],
  ["payroll", "Payroll notifications", "Updates when payslips and payroll information are available."],
  ["announcements", "System announcements", "Important HRMS and company-wide updates."],
];

function readSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!stored || typeof stored !== "object") return defaultSettings;

    return {
      ...defaultSettings,
      theme: stored.theme === "dark" ? "dark" : "light",
      language: ["en", "ta", "si"].includes(stored.language) ? stored.language : "en",
      photo: typeof stored.photo === "string" ? stored.photo : "",
      notifications: {
        ...defaultSettings.notifications,
        ...(stored.notifications && typeof stored.notifications === "object"
          ? Object.fromEntries(
              Object.entries(defaultSettings.notifications).map(([key, value]) => [
                key,
                typeof stored.notifications[key] === "boolean" ? stored.notifications[key] : value,
              ]),
            )
          : {}),
      },
    };
  } catch {
    return defaultSettings;
  }
}

function displayValue(value) {
  return typeof value === "string" && value.trim() ? value : "Managed by HR";
}

function prepareProfilePhoto(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Your browser could not process this image."));
        return;
      }

      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/webp", 0.82));
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("This image could not be opened. Choose a different photo."));
    };
    image.src = objectUrl;
  });
}

function getCurrentDeviceName() {
  const userAgent = navigator.userAgent;
  const browser = /Edg\//.test(userAgent)
    ? "Microsoft Edge"
    : /Chrome\//.test(userAgent)
      ? "Google Chrome"
      : /Firefox\//.test(userAgent)
        ? "Mozilla Firefox"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "Web browser";
  const platform = /Windows/.test(userAgent)
    ? "Windows"
    : /Mac OS/.test(userAgent)
      ? "macOS"
      : /Android/.test(userAgent)
        ? "Android"
        : /iPhone|iPad/.test(userAgent)
          ? "iOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "this device";
  return `${browser} on ${platform}`;
}

export default function EmployeeSettings({ onSignedOut }) {
  const [settings, setSettings] = useState(readSettings);
  const [profile, setProfile] = useState(null);
  const [profileStatus, setProfileStatus] = useState("loading");
  const [profileError, setProfileError] = useState("");
  const [profileRetry, setProfileRetry] = useState(0);
  const [profileDraft, setProfileDraft] = useState({ fullName: "", phone: "" });
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState("");
  const [profileSaveMessage, setProfileSaveMessage] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [password, setPassword] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [logoutState, setLogoutState] = useState("idle");
  const [logoutError, setLogoutError] = useState("");
  const photoInput = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadProfile() {
      try {
        const body = await apiRequest("/api/employees/me", { signal: controller.signal });
        setProfile(body.employee ?? null);
        setProfileStatus(body.employee ? "loaded" : "error");
        if (body.employee) {
          setProfileDraft({
            fullName: body.employee.fullName || "",
            phone: body.employee.phone || "",
          });
        }
        if (!body.employee) setProfileError("The HRMS API did not return an employee profile.");
      } catch (error) {
        if (error.name === "AbortError") return;
        setProfileStatus("error");
        setProfileError(error.message || "Unable to load your employee profile.");
      }
    }
    loadProfile();
    return () => controller.abort();
  }, [profileRetry]);

  function saveSettings(nextSettings) {
    setSettings(nextSettings);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSettings));
      setSaveMessage("Your personal settings are saved on this device.");
    } catch {
      setSaveMessage("Settings changed, but this browser could not save them.");
    }
  }

  function updateNotification(name) {
    saveSettings({
      ...settings,
      notifications: {
        ...settings.notifications,
        [name]: !settings.notifications[name],
      },
    });
  }

  async function handlePhotoChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setSaveMessage("Choose a JPG, PNG, WebP or GIF image.");
      return;
    }
    if (file.size > MAX_SOURCE_PHOTO_SIZE) {
      setSaveMessage("Choose an image smaller than 5 MB.");
      return;
    }

    try {
      const photo = await prepareProfilePhoto(file);
      if (photo.length > MAX_PHOTO_SIZE * 1.4) {
        setSaveMessage("This photo could not be compressed enough to save. Choose a smaller image.");
        return;
      }
      saveSettings({ ...settings, photo });
    } catch (error) {
      setSaveMessage(error.message || "The selected photo could not be processed.");
    }
  }

  function removePhoto() {
    saveSettings({ ...settings, photo: "" });
  }

  async function saveProfile(event) {
    event.preventDefault();
    setProfileSaving(true);
    setProfileSaveError("");
    setProfileSaveMessage("");
    try {
      const response = await apiRequest("/api/employees/me", {
        method: "PATCH",
        body: {
          fullName: profileDraft.fullName.trim(),
          phone: profileDraft.phone.trim() || null,
        },
      });
      if (!response.employee) {
        throw new Error("The HRMS API did not return the updated employee profile.");
      }
      setProfile(response.employee);
      setProfileDraft({
        fullName: response.employee.fullName || "",
        phone: response.employee.phone || "",
      });
      setEditingProfile(false);
      setProfileSaveMessage(response.message || "Your profile has been updated.");
    } catch (error) {
      setProfileSaveError(error.message || "Unable to update your employee profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setPasswordError("");
    setPasswordMessage("");
    if (password.newPassword.length < 8 || password.newPassword.length > 128) {
      setPasswordError("Your new password must be between 8 and 128 characters.");
      return;
    }
    if (password.newPassword !== password.confirmPassword) {
      setPasswordError("The new password and confirmation do not match.");
      return;
    }
    if (password.newPassword === password.currentPassword) {
      setPasswordError("Choose a new password that differs from your current password.");
      return;
    }

    setPasswordSaving(true);
    try {
      const body = await apiRequest("/api/auth/change-password", {
        method: "POST",
        body: {
          currentPassword: password.currentPassword,
          newPassword: password.newPassword,
        },
      });
      setPassword({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setPasswordMessage(body.message || "Your password has been changed.");
    } catch (error) {
      setPasswordError(error.message || "Unable to change your password. Please try again.");
    } finally {
      setPasswordSaving(false);
    }
  }

  async function signOutCurrentDevice() {
    if (!window.confirm("Sign out of this device? You will need to sign in again to continue.")) return;
    setLogoutError("");
    setLogoutState("signing-out");
    try {
      await apiRequest("/api/auth/logout", {
        method: "POST",
      });
      setLogoutState("signed-out");
      onSignedOut?.();
    } catch (error) {
      setLogoutState("idle");
      setLogoutError(error.message || "Unable to sign out this device. Please try again.");
    }
  }

  const name = profileStatus === "loading" ? "Loading profile…" : profile?.fullName || "Not available";
  const email = profileStatus === "loading" ? "Loading profile…" : profile?.email || "Not available";
  const employeeId = profile?.employeeId ?? "Not available";
  const jobRole =
    profile?.jobRole ??
    profile?.position?.name ??
    profile?.positionName ??
    profile?.jobTitle ??
    "";
  const isManager = typeof jobRole === "string" && jobRole.trim().toLowerCase() === "manager";

  return (
    <div className="settings-page" data-theme={settings.theme}>
      <header className="settings-page-heading">
        <div>
          <div className="breadcrumbs">Personal settings</div>
          <h1>Settings</h1>
          <p>Manage your profile and personal preferences.</p>
        </div>
        <span className="settings-scope"><span aria-hidden="true" /> Personal account</span>
      </header>

      <div className="settings-layout">
        <nav aria-label="Settings sections" className="settings-nav">
          <span className="settings-nav-label">SETTINGS</span>
          <a href="#profile-section"><span aria-hidden="true">◉</span> Profile</a>
          <a href="#security-section"><span aria-hidden="true">◇</span> Security</a>
          <a href="#notifications-section"><span aria-hidden="true">♧</span> Notifications</a>
          <a href="#appearance-section"><span aria-hidden="true">◐</span> Appearance</a>
          <a href="#language-section"><span aria-hidden="true">文</span> Language</a>
          {isManager && <a href="#team-settings-section"><span aria-hidden="true">▦</span> Team Setting</a>}
          <div className="settings-nav-note">
            <span aria-hidden="true">🔒</span>
            <p>Only the personal fields supported by the HRMS API can be changed here.</p>
          </div>
        </nav>

        <div className="settings-content">
          <section aria-labelledby="settings-profile" className="settings-card" id="profile-section">
            <div className="settings-card-heading">
              <div>
                <span className="settings-eyebrow">PERSONAL INFORMATION</span>
                <h2 id="settings-profile">Profile</h2>
                <p>Update the personal details supported by your HRMS account.</p>
              </div>
              <button
                className="button button-secondary"
                disabled={profileStatus !== "loaded" || profileSaving}
                onClick={() => {
                  setProfileSaveError("");
                  setProfileSaveMessage("");
                  setProfileDraft({
                    fullName: profile?.fullName || "",
                    phone: profile?.phone || "",
                  });
                  setEditingProfile((current) => !current);
                }}
                type="button"
              >
                {editingProfile ? "Cancel editing" : "Edit profile"}
              </button>
            </div>

            <div className="settings-profile-content">
              <div className="settings-avatar-wrap">
                {settings.photo ? (
                  <img alt={`${name}'s profile`} className="settings-avatar" src={settings.photo} />
                ) : (
                  <div aria-hidden="true" className="settings-avatar settings-avatar-placeholder">
                    {(profile?.fullName || "E").trim().charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="settings-photo-actions">
                  <button className="button button-secondary settings-photo-button" onClick={() => photoInput.current?.click()} type="button">
                    Change photo
                  </button>
                  <span>JPG, PNG, WebP or GIF · max 5 MB</span>
                  <input
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    aria-label="Choose a profile photo"
                    className="sr-only"
                    onChange={handlePhotoChange}
                    ref={photoInput}
                    type="file"
                  />
                  {settings.photo && (
                    <button className="text-button settings-remove-photo" onClick={removePhoto} type="button">
                      Remove photo
                    </button>
                  )}
                </div>
              </div>

              <div className="settings-profile-grid">
                <ReadOnlyField label="Email address" value={email} />
                <ReadOnlyField label="Department" value={displayValue(profile?.department?.name ?? profile?.departmentName)} />
                <ReadOnlyField label="Job position" value={displayValue(profile?.position?.name ?? profile?.positionName)} />
                <ReadOnlyField label="Employee ID" value={employeeId} />
                {!editingProfile && <ReadOnlyField label="Display name" value={name} />}
                {!editingProfile && <ReadOnlyField label="Phone" value={displayValue(profile?.phone)} />}
              </div>
            </div>
            {editingProfile && (
              <form className="settings-password-form" onSubmit={saveProfile}>
                <div className="settings-password-fields">
                  <label className="settings-field">
                    <span>Display name</span>
                    <input
                      autoComplete="name"
                      maxLength={150}
                      onChange={(event) => setProfileDraft((current) => ({ ...current, fullName: event.target.value }))}
                      required
                      value={profileDraft.fullName}
                    />
                  </label>
                  <label className="settings-field">
                    <span>Phone</span>
                    <input
                      autoComplete="tel"
                      maxLength={20}
                      onChange={(event) => setProfileDraft((current) => ({ ...current, phone: event.target.value }))}
                      type="tel"
                      value={profileDraft.phone}
                    />
                  </label>
                </div>
                {profileSaveError && <p className="settings-inline-error" role="alert">{profileSaveError}</p>}
                <button className="button button-primary settings-save-button" disabled={profileSaving} type="submit">
                  {profileSaving ? "Saving…" : "Save profile"}
                </button>
              </form>
            )}
            {profileSaveMessage && <p className="settings-inline-success" role="status">{profileSaveMessage}</p>}
            {profileStatus === "error" && (
              <div className="settings-profile-error">
                <p className="settings-inline-error" role="alert">{profileError}</p>
                <button className="text-button" onClick={() => { setProfileStatus("loading"); setProfileRetry((attempt) => attempt + 1); }} type="button">
                  Retry profile load
                </button>
              </div>
            )}
            <p className="settings-field-note">Photos are resized and stored in this browser. HRMS photo upload is not available.</p>
          </section>

          <section aria-labelledby="settings-security" className="settings-card" id="security-section">
            <div className="settings-card-heading">
              <div>
                <span className="settings-eyebrow">ACCOUNT PROTECTION</span>
                <h2 id="settings-security">Security</h2>
                <p>Keep your account safe with a strong, unique password.</p>
              </div>
            </div>

            <div className="settings-device-row">
              <div aria-hidden="true" className="settings-device-icon">⌘</div>
              <div className="settings-device-copy">
                <strong>{getCurrentDeviceName()}</strong>
                <span>{logoutState === "signed-out" ? "Session signed out" : "Current session · This device"}</span>
              </div>
              <span className="settings-current-badge">CURRENT</span>
            </div>
            <div className="settings-device-actions">
              <p className="settings-field-note">You can end this session here. The HRMS API does not provide a list of other devices.</p>
              <button
                className="button button-secondary settings-device-button"
                disabled={logoutState !== "idle"}
                onClick={signOutCurrentDevice}
                type="button"
              >
                {logoutState === "signing-out" ? "Signing out…" : logoutState === "signed-out" ? "Signed out" : "Sign out this device"}
              </button>
            </div>
            {logoutError && <p className="settings-inline-error" role="alert">{logoutError}</p>}
            <p className="settings-field-note">Changing your password will sign out your other active sessions.</p>

            <form className="settings-password-form" onSubmit={changePassword}>
              <h3>Change password</h3>
              <div className="settings-password-fields">
                <label className="settings-field">
                  <span>Current password</span>
                  <input
                    autoComplete="current-password"
                    onChange={(event) => setPassword((current) => ({ ...current, currentPassword: event.target.value }))}
                    required
                    type="password"
                    value={password.currentPassword}
                  />
                </label>
                <label className="settings-field">
                  <span>New password</span>
                  <input
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={128}
                    onChange={(event) => setPassword((current) => ({ ...current, newPassword: event.target.value }))}
                    required
                    type="password"
                    value={password.newPassword}
                  />
                </label>
                <label className="settings-field">
                  <span>Confirm new password</span>
                  <input
                    autoComplete="new-password"
                    maxLength={128}
                    onChange={(event) => setPassword((current) => ({ ...current, confirmPassword: event.target.value }))}
                    required
                    type="password"
                    value={password.confirmPassword}
                  />
                </label>
              </div>
              {passwordError && <p className="settings-inline-error" role="alert">{passwordError}</p>}
              {passwordMessage && <p className="settings-inline-success" role="status">{passwordMessage}</p>}
              <button className="button button-primary settings-save-button" disabled={passwordSaving} type="submit">
                {passwordSaving ? "Updating…" : "Update password"}
              </button>
            </form>
          </section>

          <section aria-labelledby="settings-notifications" className="settings-card" id="notifications-section">
            <div className="settings-card-heading">
              <div>
                <span className="settings-eyebrow">STAY INFORMED</span>
                <h2 id="settings-notifications">Notifications</h2>
                <p>Choose the updates you want to receive.</p>
              </div>
            </div>
            <div className="settings-options">
              {notificationOptions.map(([key, label, description]) => (
                <div className="settings-option-row" key={key}>
                  <div className="settings-option-copy">
                    <strong>{label}</strong>
                    <span>{description}</span>
                  </div>
                  <button
                    aria-checked={settings.notifications[key]}
                    aria-label={`${label}: ${settings.notifications[key] ? "On" : "Off"}`}
                    className={`settings-switch ${settings.notifications[key] ? "is-on" : ""}`}
                    onClick={() => updateNotification(key)}
                    role="switch"
                    type="button"
                  >
                    <span />
                  </button>
                </div>
              ))}
            </div>
            <p className="settings-field-note">Notification preferences are saved on this device; delivery controls are not connected to the HRMS API.</p>
          </section>

          <section aria-labelledby="settings-appearance" className="settings-card settings-appearance-card" id="appearance-section">
            <div className="settings-card-heading">
              <div>
                <span className="settings-eyebrow">MAKE IT YOURS</span>
                <h2 id="settings-appearance">Appearance</h2>
                <p>Choose a theme that feels comfortable to use.</p>
              </div>
            </div>
            <div className="settings-theme-options" role="group" aria-label="Theme">
              <ThemeOption
                description="Bright and clear"
                icon="☀"
                label="Light"
                onSelect={() => saveSettings({ ...settings, theme: "light" })}
                selected={settings.theme === "light"}
              />
              <ThemeOption
                description="Easy on the eyes"
                icon="☾"
                label="Dark"
                onSelect={() => saveSettings({ ...settings, theme: "dark" })}
                selected={settings.theme === "dark"}
              />
            </div>
          </section>

          <section aria-labelledby="settings-language" className="settings-card settings-language-card" id="language-section">
            <div className="settings-card-heading">
              <div>
                <span className="settings-eyebrow">REGIONAL PREFERENCES</span>
                <h2 id="settings-language">Language</h2>
                <p>Select your preferred language for HRMS.</p>
              </div>
            </div>
            <label className="settings-field settings-language-field">
              <span>Display language</span>
              <select
                onChange={(event) => saveSettings({ ...settings, language: event.target.value })}
                value={settings.language}
              >
                <option value="en">English</option>
                <option value="ta">தமிழ் (Tamil)</option>
                <option value="si">සිංහල (Sinhala)</option>
              </select>
            </label>
            <p className="settings-field-note">Your language preference is saved on this device. Translations will be available when localization is connected.</p>
          </section>

          {isManager && (
            <section aria-labelledby="settings-team" className="settings-card" id="team-settings-section">
              <div className="settings-card-heading">
                <div>
                  <span className="settings-eyebrow">TEAM POLICY</span>
                  <h2 id="settings-team">Team Setting</h2>
                  <p>Current work and approval defaults for your team.</p>
                </div>
                <span className="settings-readonly-badge">READ ONLY</span>
              </div>
              <div className="settings-team-values">
                <p className="settings-field-note">Team policy settings are not available from the current HRMS API.</p>
              </div>
            </section>
          )}
          <p aria-live="polite" className="settings-save-message">{saveMessage}</p>
        </div>
      </div>
    </div>
  );
}

function ReadOnlyField({ label, value }) {
  return (
    <div className="settings-readonly-field">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ThemeOption({ description, icon, label, onSelect, selected }) {
  return (
    <button
      aria-pressed={selected}
      className={`settings-theme-option ${selected ? "is-selected" : ""}`}
      onClick={onSelect}
      type="button"
    >
      <span aria-hidden="true" className="settings-theme-icon">{icon}</span>
      <span className="settings-theme-copy"><strong>{label}</strong><span>{description}</span></span>
      <span aria-hidden="true" className="settings-theme-radio" />
    </button>
  );
}

import { useEffect, useId, useRef, useState } from "react";

export default function ProfileMenu({
  compact = false,
  userContext,
  profileName,
  profileRole,
  onSignOut,
  signingOut,
  signOutError,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);
  const menuId = useId();
  const initials = profileName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((name) => name[0])
    .join("")
    .toUpperCase();

  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!menuRef.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("click", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("click", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  async function handleSignOut() {
    const signedOut = await onSignOut();
    if (signedOut) setIsOpen(false);
  }

  return (
    <div
      className={`profile-menu-wrap ${compact ? "profile-menu-compact" : "sidebar-profile"}`}
      ref={menuRef}
    >
      {!compact && (
        <>
          <div aria-hidden="true" className="avatar">{initials || "?"}</div>
          <div className="profile-copy">
            <strong>{profileName}</strong>
            <span>{profileRole}</span>
          </div>
        </>
      )}
      <button
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label="Open profile menu"
        className="profile-menu"
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        ···
      </button>
      {isOpen && (
        <div
          className="profile-menu-dropdown"
          id={menuId}
        >
          {compact && <strong className="profile-menu-identity">{profileName} · {profileRole}</strong>}
          {userContext ? (
            <button
              className="profile-menu-signout"
              disabled={signingOut}
              onClick={handleSignOut}
              type="button"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          ) : (
            <span className="profile-menu-signed-out">Not signed in</span>
          )}
          {signOutError && <p className="profile-menu-error" role="alert">{signOutError}</p>}
        </div>
      )}
    </div>
  );
}

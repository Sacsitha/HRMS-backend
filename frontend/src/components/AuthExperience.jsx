import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../api/client.js";

// Read the one-time setup token from the fragment, which is not sent in the initial HTTP request.
function getPasswordSetupToken() {
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
}

function BrandLockup() {
  return (
    <div className="auth-brand-lockup">
      <span aria-hidden="true" className="auth-brand-mark">H</span>
      <span className="auth-brand-name">HRMS</span>
      <span className="auth-company-name">Syntax9 (Pvt) Ltd</span>
    </div>
  );
}

function CodeField({ label, value, onChange, disabled }) {
  const inputs = useRef([]);

  function updateDigit(index, rawValue) {
    const digits = rawValue.replace(/\D/g, "");
    if (!digits) {
      const next = value.split("");
      next[index] = "";
      onChange(next.join(""));
      return;
    }

    const next = value.split("");
    const enteredDigits = digits.slice(0, 6 - index);
    enteredDigits.split("").forEach((digit, offset) => {
      next[index + offset] = digit;
    });
    onChange(next.join("").slice(0, 6));
    inputs.current[Math.min(index + enteredDigits.length, 5)]?.focus();
  }

  function pasteCode(event) {
    event.preventDefault();
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    onChange(digits);
    inputs.current[Math.min(digits.length, 5)]?.focus();
  }

  return (
    <fieldset className="auth-code-field" disabled={disabled}>
      <legend>{label}</legend>
      <div className="auth-code-inputs">
        {Array.from({ length: 6 }, (_, index) => (
          <input
            aria-label={`${label}, digit ${index + 1}`}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            inputMode="numeric"
            key={index}
            maxLength={1}
            onChange={(event) => updateDigit(index, event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Backspace" && !value[index] && index > 0) {
                inputs.current[index - 1]?.focus();
              } else if (event.key === "ArrowLeft" && index > 0) {
                inputs.current[index - 1]?.focus();
              } else if (event.key === "ArrowRight" && index < 5) {
                inputs.current[index + 1]?.focus();
              }
            }}
            onPaste={pasteCode}
            pattern="[0-9]*"
            ref={(element) => { inputs.current[index] = element; }}
            type="text"
            value={value[index] ?? ""}
          />
        ))}
      </div>
    </fieldset>
  );
}

export default function AuthExperience({ onAuthenticated }) {
  const [resetToken, setResetToken] = useState(getPasswordSetupToken);
  const [screen, setScreen] = useState(() => (getPasswordSetupToken() ? "reset" : "login"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [rememberEmail, setRememberEmail] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [challengeId, setChallengeId] = useState("");
  const [expiresAt, setExpiresAt] = useState(0);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const [emailOtp, setEmailOtp] = useState("");
  const [smsOtp, setSmsOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    try {
      const savedEmail = window.localStorage.getItem("hrms.remembered-email");
      if (savedEmail) {
        setEmail(savedEmail);
        setRememberEmail(true);
      }
    } catch {
      setNotice("Email remembering is unavailable in this browser.");
    }
  }, []);

  useEffect(() => {
    if (screen !== "mfa") return undefined;
    const intervalId = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [screen]);

  const secondsLeft = Math.max(0, Math.ceil((expiresAt - clock) / 1000));
  const resendSecondsLeft = Math.max(0, Math.ceil((resendAvailableAt - clock) / 1000));
  const formattedTime = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;

  async function startLogin() {
    const result = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { email: email.trim(), password },
    });
    if (typeof result.challengeId !== "string" || !Number.isFinite(result.expiresIn) || result.expiresIn <= 0) {
      throw new Error("The server did not return a valid verification challenge.");
    }
    const now = Date.now();
    setChallengeId(result.challengeId);
    setExpiresAt(now + result.expiresIn * 1000);
    setResendAvailableAt(now + 30_000);
    setEmailOtp("");
    setSmsOtp("");
    setClock(now);
    setScreen("mfa");
    setNotice("");
  }

  async function submitLogin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (rememberEmail) {
        window.localStorage.setItem("hrms.remembered-email", email.trim());
      } else {
        window.localStorage.removeItem("hrms.remembered-email");
      }
    } catch {
      setNotice("Email remembering is unavailable in this browser.");
    }
    try {
      await startLogin();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function submitVerification(event) {
    event.preventDefault();
    if (secondsLeft === 0) {
      setError("Your verification codes have expired. Request new codes to continue.");
      return;
    }
    // The challenge requires separate six-digit codes from both delivery channels.
    if (!/^\d{6}$/.test(emailOtp) || !/^\d{6}$/.test(smsOtp)) {
      setError("Enter both six-digit verification codes.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = await apiRequest("/api/auth/verify-otp", {
        method: "POST",
        body: { challengeId, emailOtp, smsOtp },
      });
      if (typeof result.token !== "string" || !result.token) {
        throw new Error("The server did not return a valid sign-in session.");
      }
      setPassword("");
      onAuthenticated({ email: email.trim(), token: result.token });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to verify the codes.");
    } finally {
      setBusy(false);
    }
  }

  async function resendCodes() {
    setBusy(true);
    setError("");
    try {
      await startLogin();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to resend verification codes.");
    } finally {
      setBusy(false);
    }
  }

  async function requestPasswordReset(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest("/api/auth/password-reset/request", {
        method: "POST",
        body: { email: email.trim() },
      });
      setNotice(result.message || "If an account exists for that email, reset instructions will be sent.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to request a password reset.");
    } finally {
      setBusy(false);
    }
  }

  async function submitPasswordReset(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword.length < 8 || newPassword.length > 128) {
      setError("Choose a password between 8 and 128 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The password confirmation does not match.");
      return;
    }
    setBusy(true);
    try {
      const result = await apiRequest("/api/auth/password-reset/confirm", {
        method: "POST",
        body: { token: resetToken, newPassword },
      });
      setNewPassword("");
      setConfirmPassword("");
      setResetToken("");
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      setScreen("login");
      setNotice(result.message || "Password set successfully. Sign in with your new password.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to set your password.");
    } finally {
      setBusy(false);
    }
  }

  function returnToLogin() {
    setScreen("login");
    setPassword("");
    setChallengeId("");
    setEmailOtp("");
    setSmsOtp("");
    setError("");
    setNotice("");
  }

  return (
    <main className={`auth-page ${screen === "login" || screen === "forgot" ? "auth-page-login" : "auth-page-mfa"}`}>
      <section aria-labelledby="auth-heading" className="auth-card">
        <BrandLockup />

        {screen === "login" && (
          <>
            <header className="auth-heading">
              <p className="auth-eyebrow">WELCOME BACK</p>
              <h1 id="auth-heading">Sign in to your account</h1>
              <p>Enter your work credentials to continue.</p>
            </header>
            <form className="auth-form" onSubmit={submitLogin}>
              <label className="auth-label" htmlFor="login-email">Email Address</label>
              <input
                autoComplete="username"
                className="auth-input"
                id="login-email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@company.com"
                required
                type="email"
                value={email}
              />
              <label className="auth-label" htmlFor="login-password">Password</label>
              <div className="auth-password-field">
                <input
                  autoComplete="current-password"
                  className="auth-input"
                  id="login-password"
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                />
                <button
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="auth-password-toggle"
                  onClick={() => setShowPassword((current) => !current)}
                  type="button"
                >
                  <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
              <div className="auth-form-options">
                <label className="auth-checkbox-label">
                  <input
                    checked={rememberEmail}
                    onChange={(event) => setRememberEmail(event.target.checked)}
                    type="checkbox"
                  />
                  <span>Remember email</span>
                </label>
                <button className="auth-text-button" onClick={() => { setScreen("forgot"); setError(""); setNotice(""); }} type="button">
                  Forgot your password?
                </button>
              </div>
              {error && <p className="auth-message auth-message-error" role="alert">{error}</p>}
              <button className="auth-submit" disabled={busy} type="submit">
                {busy ? "Signing in..." : "Sign In"}
              </button>
            </form>
          </>
        )}

        {screen === "mfa" && (
          <>
            <button className="auth-back-button" onClick={returnToLogin} type="button">← Back to login</button>
            <header className="auth-heading auth-mfa-heading">
              <span aria-hidden="true" className="auth-shield">✓</span>
              <p className="auth-eyebrow">TWO-STEP VERIFICATION</p>
              <h1 id="auth-heading">Verify your identity</h1>
              <p>Enter the six-digit codes sent to your registered email and mobile number.</p>
            </header>
            <form className="auth-form auth-verification-form" onSubmit={submitVerification}>
              <CodeField disabled={busy} label="Email verification code" onChange={setEmailOtp} value={emailOtp} />
              <CodeField disabled={busy} label="SMS verification code" onChange={setSmsOtp} value={smsOtp} />
              <p className={`auth-expiry ${secondsLeft === 0 ? "is-expired" : ""}`}>
                {secondsLeft === 0 ? "Codes expired" : `Codes expire in ${formattedTime}`}
              </p>
              {error && <p className="auth-message auth-message-error" role="alert">{error}</p>}
              <button className="auth-submit" disabled={busy || secondsLeft === 0} type="submit">
                {busy ? "Verifying..." : "Verify & Continue"}
              </button>
              <p className="auth-resend">
                Didn’t receive the codes?{" "}
                <button
                  className="auth-text-button"
                  disabled={busy || resendSecondsLeft > 0}
                  onClick={resendCodes}
                  type="button"
                >
                  {resendSecondsLeft > 0 ? `Resend in ${resendSecondsLeft}s` : "Resend codes"}
                </button>
              </p>
            </form>
          </>
        )}

        {screen === "forgot" && (
          <>
            <button className="auth-back-button" onClick={returnToLogin} type="button">← Back to login</button>
            <header className="auth-heading">
              <p className="auth-eyebrow">ACCOUNT RECOVERY</p>
              <h1 id="auth-heading">Forgot your password?</h1>
              <p>Enter your work email and we’ll send reset instructions if an account exists.</p>
            </header>
            <form className="auth-form" onSubmit={requestPasswordReset}>
              <label className="auth-label" htmlFor="reset-email">Email Address</label>
              <input
                autoComplete="email"
                className="auth-input"
                id="reset-email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@company.com"
                required
                type="email"
                value={email}
              />
              {error && <p className="auth-message auth-message-error" role="alert">{error}</p>}
              {notice && <p className="auth-message auth-message-success" role="status">{notice}</p>}
              <button className="auth-submit" disabled={busy} type="submit">
                {busy ? "Sending..." : "Send reset instructions"}
              </button>
            </form>
          </>
        )}

        {screen === "reset" && (
          <>
            <header className="auth-heading">
              <p className="auth-eyebrow">ACCOUNT SETUP</p>
              <h1 id="auth-heading">Set your password</h1>
              <p>Choose a password to activate your HRMS account.</p>
            </header>
            <form className="auth-form" onSubmit={submitPasswordReset}>
              <label className="auth-label" htmlFor="new-password">New password</label>
              <input
                autoComplete="new-password"
                className="auth-input"
                id="new-password"
                maxLength={128}
                minLength={8}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                type="password"
                value={newPassword}
              />
              <label className="auth-label" htmlFor="confirm-password">Confirm password</label>
              <input
                autoComplete="new-password"
                className="auth-input"
                id="confirm-password"
                maxLength={128}
                minLength={8}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                type="password"
                value={confirmPassword}
              />
              {error && <p className="auth-message auth-message-error" role="alert">{error}</p>}
              <button className="auth-submit" disabled={busy || !resetToken} type="submit">
                {busy ? "Saving password..." : "Set password"}
              </button>
              {!resetToken && <p className="auth-message auth-message-error" role="alert">This setup link is invalid or missing its token.</p>}
            </form>
          </>
        )}

        <footer className="auth-footer">© {new Date().getFullYear()} Syntax9 (Pvt) Ltd</footer>
      </section>
    </main>
  );
}

import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";

export default function AuthWorkspace({ onAuthenticated }) {
  const [challengeId, setChallengeId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [smsOtp, setSmsOtp] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (!challengeId || resendIn <= 0) return undefined;
    const timeout = window.setTimeout(() => {
      setResendIn((remaining) => Math.max(remaining - 1, 0));
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [challengeId, resendIn]);

  async function startLogin(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { email, password },
      });
      if (typeof response?.challengeId !== "string") {
        throw new Error("The HRMS API did not return a verification challenge.");
      }
      setChallengeId(response.challengeId);
      setResendIn(response.resendIn ?? 60);
      setPassword("");
    } catch (requestError) {
      setError(requestError.message || "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  async function resendCodes() {
    setSubmitting(true);
    setError("");
    try {
      const response = await apiRequest("/api/auth/resend-otp", {
        method: "POST",
        body: { challengeId },
      });
      setEmailOtp("");
      setSmsOtp("");
      setResendIn(response.resendIn ?? 60);
    } catch (requestError) {
      if (requestError.body?.retryAfter) setResendIn(requestError.body.retryAfter);
      setError(requestError.message || "Unable to resend your verification codes.");
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyLogin(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await apiRequest("/api/auth/verify-otp", {
        method: "POST",
        body: { challengeId, emailOtp, smsOtp },
      });
      await onAuthenticated();
    } catch (requestError) {
      setError(requestError.message || "Unable to verify your sign-in codes.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="sign-in-heading" className="placeholder panel">
      <div aria-hidden="true" className="placeholder-icon">✦</div>
      <p className="eyebrow">HRMS ACCOUNT</p>
      <h1 id="sign-in-heading">{challengeId ? "Verify your sign-in" : "Sign in to HRMS"}</h1>
      <p>
        {challengeId
          ? "Enter the verification codes sent to your registered email and mobile number."
          : "Use your employee account to continue."}
      </p>
      <form className="form-card auth-form" onSubmit={challengeId ? verifyLogin : startLogin}>
        {challengeId ? (
          <>
            <label className="field">
              <span>Email verification code</span>
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => setEmailOtp(event.target.value)}
                pattern="[0-9]{6}"
                required
                value={emailOtp}
              />
            </label>
            <label className="field">
              <span>Mobile verification code</span>
              <input
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => setSmsOtp(event.target.value)}
                pattern="[0-9]{6}"
                required
                value={smsOtp}
              />
            </label>
          </>
        ) : (
          <>
            <label className="field">
              <span>Email address</span>
              <input
                autoComplete="username"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                autoComplete="current-password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
          </>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary" disabled={submitting} type="submit">
          {submitting ? "Please wait…" : challengeId ? "Verify and sign in" : "Continue"}
        </button>
        {challengeId && (
          <button
            className="text-button"
            disabled={submitting}
            onClick={() => {
              setChallengeId("");
              setEmailOtp("");
              setSmsOtp("");
              setResendIn(0);
              setError("");
            }}
            type="button"
          >
            Use a different account
          </button>
        )}
        {challengeId && (
          <button
            className="text-button"
            disabled={submitting || resendIn > 0}
            onClick={resendCodes}
            type="button"
          >
            {resendIn > 0 ? `Resend codes in ${resendIn}s` : "Resend codes"}
          </button>
        )}
      </form>
    </section>
  );
}

import { useState } from "react";
import { apiRequest, ApiError } from "../api/client.js";

export default function AuthenticationWorkspace({ onAuthenticated }) {
  const [challengeId, setChallengeId] = useState("");
  const [verificationStep, setVerificationStep] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const values = new FormData(event.currentTarget);
      if (!challengeId) {
        const response = await apiRequest("/auth/login", {
          method: "POST",
          body: {
            email: String(values.get("email") ?? "").trim(),
            password: String(values.get("password") ?? ""),
          },
        });
        if (typeof response?.challengeId !== "string" || response.nextStep !== "email") {
          throw new ApiError("The sign-in challenge was not returned by the server.");
        }
        setEmail(String(values.get("email") ?? "").trim());
        setChallengeId(response.challengeId);
        setVerificationStep("email");
      } else if (verificationStep === "email") {
        const response = await apiRequest("/auth/verify-otp", {
          method: "POST",
          body: {
            challengeId,
            code: String(values.get("code") ?? "").trim(),
          },
        });
        if (response?.nextStep !== "sms") {
          throw new ApiError("The server did not start SMS verification.");
        }
        setVerificationStep("sms");
      } else {
        const response = await apiRequest("/auth/verify-otp", {
          method: "POST",
          body: {
            challengeId,
            code: String(values.get("code") ?? "").trim(),
          },
        });
        if (typeof response?.token !== "string" || !response.token) {
          throw new ApiError("The server did not return an access token.");
        }
        onAuthenticated(response.token);
      }
    } catch (requestError) {
      setError(requestError.message || "Unable to sign in.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="authentication-page">
      <section aria-labelledby="authentication-title" className="authentication-card">
        <a className="brand authentication-brand" href="#">HRMS<span>.</span></a>
        <p className="eyebrow">PEOPLE OPERATIONS</p>
        <h1 id="authentication-title">
          {verificationStep === "email"
            ? "Verify your email"
            : verificationStep === "sms"
              ? "Verify your phone"
              : "Sign in to HRMS"}
        </h1>
        <p className="authentication-description">
          {verificationStep === "email"
            ? `Enter the email code printed in the backend terminal for ${email}.`
            : verificationStep === "sms"
              ? `Enter the SMS code printed in the backend terminal for ${email}.`
              : "Use your HRMS account to access live organization data."}
        </p>

        <form className="authentication-form" onSubmit={handleSubmit}>
          {verificationStep ? (
            <>
              <label className="field">
                <span>{verificationStep === "email" ? "Email" : "SMS"} verification code <b>*</b></span>
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength="6"
                  name="code"
                  pattern="[0-9]{6}"
                  placeholder="6-digit code"
                  required
                />
              </label>
              <p className="authentication-hint">The code expires after five minutes and can be tried up to five times.</p>
            </>
          ) : (
            <>
              <label className="field">
                <span>Email address <b>*</b></span>
                <input autoComplete="username" name="email" required type="email" />
              </label>
              <label className="field">
                <span>Password <b>*</b></span>
                <input autoComplete="current-password" name="password" required type="password" />
              </label>
            </>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary authentication-submit" disabled={isSubmitting} type="submit">
            {isSubmitting
              ? "Please wait..."
              : verificationStep === "email"
                ? "Verify email code"
                : verificationStep === "sms"
                  ? "Verify SMS code"
                  : "Continue"}
          </button>
          {verificationStep && (
            <button
              className="authentication-back-button"
              disabled={isSubmitting}
              onClick={() => {
                setChallengeId("");
                setVerificationStep("");
                setError("");
              }}
              type="button"
            >
              Back to sign in
            </button>
          )}
        </form>
      </section>
    </main>
  );
}

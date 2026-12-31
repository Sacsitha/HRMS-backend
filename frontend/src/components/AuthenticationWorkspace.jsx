import { useState } from "react";
import { apiRequest, ApiError } from "../api/client.js";

export default function AuthenticationWorkspace({ onAuthenticated }) {
  const [challengeId, setChallengeId] = useState("");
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
        if (typeof response?.challengeId !== "string") {
          throw new ApiError("The sign-in challenge was not returned by the server.");
        }
        setEmail(String(values.get("email") ?? "").trim());
        setChallengeId(response.challengeId);
      } else {
        const response = await apiRequest("/auth/verify-otp", {
          method: "POST",
          body: {
            challengeId,
            emailOtp: String(values.get("emailOtp") ?? "").trim(),
            smsOtp: String(values.get("smsOtp") ?? "").trim(),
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
        <h1 id="authentication-title">{challengeId ? "Verify your identity" : "Sign in to HRMS"}</h1>
        <p className="authentication-description">
          {challengeId
            ? `Enter the verification codes sent to ${email} and your registered mobile number.`
            : "Use your HRMS account to access live organization data."}
        </p>

        <form className="authentication-form" onSubmit={handleSubmit}>
          {challengeId ? (
            <>
              <label className="field">
                <span>Email verification code <b>*</b></span>
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength="6"
                  name="emailOtp"
                  pattern="[0-9]{6}"
                  placeholder="6-digit code"
                  required
                />
              </label>
              <label className="field">
                <span>SMS verification code <b>*</b></span>
                <input
                  inputMode="numeric"
                  maxLength="6"
                  name="smsOtp"
                  pattern="[0-9]{6}"
                  placeholder="6-digit code"
                  required
                />
              </label>
              <p className="authentication-hint">Both verification codes are required. Codes expire after five minutes.</p>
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
            {isSubmitting ? "Please wait..." : challengeId ? "Verify and continue" : "Continue"}
          </button>
          {challengeId && (
            <button
              className="authentication-back-button"
              disabled={isSubmitting}
              onClick={() => {
                setChallengeId("");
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

import { useEffect, useState } from "react";
import { ApiError, performanceApi } from "../api.js";
import MyPerformanceWorkspace from "./MyPerformanceWorkspace.jsx";
import MyPayslipWorkspace from "./MyPayslipWorkspace.jsx";
import PayrollWorkspace from "./PayrollWorkspace.jsx";
import PerformanceWorkspace from "./PerformanceWorkspace.jsx";

function SignInPanel({ onAuthenticated, workspaceLabel = "Performance" }) {
  const [step, setStep] = useState("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [smsOtp, setSmsOtp] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submitCredentials(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const result = await performanceApi.login(email, password);
      setChallengeId(result.challengeId);
      setPassword("");
      setStep("otp");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyCodes(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await performanceApi.verifyOtp(challengeId, emailOtp, smsOtp);
      await onAuthenticated();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="performance-signin-title" className="performance-auth-card panel">
      <div className="placeholder-icon" aria-hidden="true">🔒</div>
      <p className="eyebrow">SECURE HRMS WORKSPACE</p>
      <h1 id="performance-signin-title">Sign in to {workspaceLabel}</h1>
      <p>Use your HRMS account to access information permitted for your role.</p>
      {step === "credentials" ? (
        <form className="performance-auth-form" onSubmit={submitCredentials}>
          <label className="field">
            <span>Email</span>
            <input autoComplete="username" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
          </label>
          <label className="field">
            <span>Password</span>
            <input autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
          <button className="button button-primary" disabled={submitting} type="submit">
            {submitting ? "Signing in…" : "Continue"}
          </button>
        </form>
      ) : (
        <form className="performance-auth-form" onSubmit={verifyCodes}>
          <p className="otp-instructions">Enter the separate six-digit codes sent to your registered email and mobile number.</p>
          <label className="field">
            <span>Email verification code</span>
            <input autoComplete="one-time-code" inputMode="numeric" maxLength={6} onChange={(event) => setEmailOtp(event.target.value)} pattern="[0-9]{6}" required value={emailOtp} />
          </label>
          <label className="field">
            <span>SMS verification code</span>
            <input inputMode="numeric" maxLength={6} onChange={(event) => setSmsOtp(event.target.value)} pattern="[0-9]{6}" required value={smsOtp} />
          </label>
          <button className="button button-primary" disabled={submitting} type="submit">
            {submitting ? "Verifying…" : "Verify and sign in"}
          </button>
          <button className="text-button" onClick={() => {
            setStep("credentials");
            setChallengeId("");
            setEmailOtp("");
            setSmsOtp("");
            setError("");
          }} type="button">
            Back to sign in
          </button>
        </form>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <p className="performance-auth-footnote">{workspaceLabel} data is loaded from the HRMS database after authentication.</p>
    </section>
  );
}

function AccessDenied({ onNavigate, workspace = "Team reviews", targetView = "my-performance" }) {
  const title = workspace === "Payroll"
    ? "Payroll is not available"
    : workspace === "My Payslip"
      ? "My Payslip is not available"
      : `${workspace} are not available`;
  return (
    <section className="placeholder panel">
      <div aria-hidden="true" className="placeholder-icon">!</div>
      <p className="eyebrow">ACCESS RESTRICTED</p>
      <h1>{title}</h1>
      <p>Your role does not have permission to access this workspace.</p>
      <button className="button button-primary" onClick={() => onNavigate(targetView)} type="button">
        Return to workspace
      </button>
    </section>
  );
}

export default function PerformanceAccess({
  activeView,
  initialContext,
  onContextChange,
  onNavigate,
}) {
  const [context, setContext] = useState(initialContext ?? null);
  const [loading, setLoading] = useState(!initialContext);
  const [loadError, setLoadError] = useState("");

  async function refreshContext() {
    const response = await performanceApi.getContext();
    setContext(response.data);
    onContextChange(response.data);
    setLoadError("");
  }

  useEffect(() => {
    if (initialContext) {
      setContext(initialContext);
      setLoading(false);
      return undefined;
    }
    setContext(null);
    setLoadError("");
    setLoading(true);
    let active = true;
    performanceApi.getContext()
      .then((response) => {
        if (active) {
          setContext(response.data);
          onContextChange(response.data);
        }
      })
      .catch((error) => {
        if (active && (!(error instanceof ApiError) || error.status !== 401)) {
          setLoadError(error.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [initialContext, onContextChange]);

  if (loading) {
    return <section aria-live="polite" className="performance-loading panel">Checking your HRMS session…</section>;
  }
  if (loadError && !context) {
    const workspaceLabel = activeView === "payroll"
      ? "Payroll"
      : activeView === "my-payslip" ? "My Payslip" : "Performance";
    return (
      <section className="performance-auth-card panel">
        <h1>{workspaceLabel === "Performance" ? "Performance data unavailable" : `${workspaceLabel} access unavailable`}</h1>
        <p className="form-error" role="alert">{loadError}</p>
        <button className="button button-secondary" onClick={() => {
          setLoading(true);
          setLoadError("");
          refreshContext().catch((error) => setLoadError(error.message)).finally(() => setLoading(false));
        }} type="button">
          Retry
        </button>
      </section>
    );
  }
  if (!context) {
    const workspaceLabel = activeView === "payroll"
      ? "Payroll"
      : activeView === "my-payslip" ? "My Payslip" : "Performance";
    return <SignInPanel onAuthenticated={refreshContext} workspaceLabel={workspaceLabel} />;
  }

  if (activeView === "payroll") {
    return context.permissions.includes("payroll:view")
      ? <PayrollWorkspace userContext={context} onNavigate={onNavigate} />
      : <AccessDenied onNavigate={onNavigate} workspace="Payroll" targetView="dashboard" />;
  }
  if (!context.employeeId) {
    return (
      <section className="performance-auth-card panel">
        <h1>Employee profile required</h1>
        <p>Your HRMS account is not associated with an employee record.</p>
      </section>
    );
  }
  if (activeView === "my-payslip") {
    return context.permissions.includes("payroll:self:read")
      ? <MyPayslipWorkspace />
      : <AccessDenied onNavigate={onNavigate} workspace="My Payslip" targetView="dashboard" />;
  }

  const canViewTeam = context.permissions.includes("performance:evaluations:team:read");
  const canReviewOthers = context.permissions.includes("performance:evaluations:write");
  if (activeView === "performance") {
    return canViewTeam
      ? <PerformanceWorkspace context={context} onNavigate={onNavigate} canReviewOthers={canReviewOthers} />
      : <AccessDenied onNavigate={onNavigate} />;
  }
  return (
    <MyPerformanceWorkspace
      employeeId={context.employeeId}
      showTeamLink={canViewTeam}
      onNavigate={onNavigate}
    />
  );
}

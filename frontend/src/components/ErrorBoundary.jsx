import { Component } from "react";

// React error boundaries catch render/lifecycle failures, not rejected async work or event-handler errors.
export default class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("Unhandled frontend render error:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="auth-page">
          <section aria-labelledby="frontend-error-heading" className="auth-card" role="alert">
            <h1 id="frontend-error-heading">Something went wrong</h1>
            <p>The page encountered an unexpected error. Reload the app to continue.</p>
            <button className="auth-submit" onClick={() => window.location.reload()} type="button">
              Reload app
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

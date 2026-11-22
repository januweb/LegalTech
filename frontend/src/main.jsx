import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import "./styles.css";

// #APPLICATION-ENTRY
class AppErrorBoundary extends React.Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("Unhandled application render error", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="render-error-fallback" role="alert">
          {/* #APPLICATION-ERROR-FALLBACK */}
          <h1>This page could not be displayed</h1>
          <p>An unexpected rendering error occurred. Reload the application to continue.</p>
          <button type="button" onClick={() => window.location.reload()}>
            Reload application
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        {/* #LEGAL-TECH-BRANDING */}
        <App />
      </BrowserRouter>
    </AppErrorBoundary>
  </React.StrictMode>,
);

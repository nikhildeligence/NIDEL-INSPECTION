/*
SAFETY NET: if a page crashes because of an unexpected error, show a short
message with a Reload button instead of a blank white page. The error is logged
(src/lib/logger.js). Pages that work normally are not affected.
*/
import React from "react";
import Brand from "../features/accounts/Brand.jsx";
import { logError } from "../lib/logger.js";

export default class ErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error, info) {
    logError(error, "page crashed" + (info?.componentStack || ""));
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="auth-loading">
        <Brand />
        <p role="alert">
          Something went wrong on this page. Your saved work is safe.
        </p>
        <button
          className="button button-dark"
          onClick={() => location.reload()}
        >
          Reload the page
        </button>
      </div>
    );
  }
}

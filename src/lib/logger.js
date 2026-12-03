/*
ERROR LOGGING: one place for errors that the app handles quietly (best-effort
saves, cleanups, link refreshes). Users see nothing different. During
development the error is shown in the browser console; in production it is
passed to a monitoring service once one is connected with setErrorReporter().
*/
let reporter = null;

// Connect a monitoring service (for example Sentry): fn(error, context).
export function setErrorReporter(fn) {
  reporter = typeof fn === "function" ? fn : null;
}

// Record an error with a short description of where it happened.
export function logError(error, context = "") {
  if (import.meta.env?.DEV)
    console.warn("[NiDel]" + (context ? " " + context + ":" : ""), error);
  try {
    reporter?.(error, context);
  } catch {
    // A broken reporter must never break the page.
  }
}

// For promise chains: promise.catch(quietly("saving the comment library")).
export const quietly = (context) => (error) => logError(error, context);

import React, { useEffect, useRef, useState } from "react";
import { Check, FileText, FileUp, X, AlertTriangle } from "lucide-react";
import { formatTime, serviceSummary } from "../model/booking-model.js";
import {
  START_CHECKS,
  outsideStartWindow,
  readyToStart,
} from "../model/start-inspection-model.js";
export default function InspectionStartDialog({
  mode,
  kind = "basic",
  request,
  onClose,
  onStart,
  onUpload,
  onGenerate,
}) {
  const dialog = useRef(null),
    [checks, setChecks] = useState({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    const previous = document.activeElement,
      element = dialog.current;
    element?.showModal();
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => {
      clearInterval(timer);
      element?.close();
      previous?.focus?.();
    };
  }, []);
  const outside = outsideStartWindow(request, now);
  async function start(e) {
    e.preventDefault();
    if (!readyToStart(checks, outside)) return;
    setBusy(true);
    setError("");
    try {
      await onStart(checks);
    } catch (err) {
      setError(err.message || "Unable to start inspection. Please try again.");
      setNow(Date.now());
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="bk-start-dialog bk-root"
      aria-labelledby="inspection-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id="inspection-dialog-title">
          {mode === "start"
            ? "Start inspection"
            : mode === "replace"
              ? kind === "professional"
                ? "Replace professional report"
                : "Replace basic report"
              : "Add inspection report"}
        </h2>
        <button aria-label="Close dialog" disabled={busy} onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      {mode === "start" ? (
        <form onSubmit={start}>
          <div className="bk-start-body">
            <section className="bk-start-notice">
              <strong>Starting this inspection will</strong>
              <p>
                <Check size={14} /> Mark the assignment as In progress
              </p>
              <p>
                <Check size={14} /> Make inspection report upload available
              </p>
              <p>
                <Check size={14} /> Record the start in the shared activity
                history
              </p>
            </section>
            <dl className="bk-start-summary">
              <div>
                <dt>Property</dt>
                <dd>
                  {request.details.address}
                  <small>
                    {request.details.city}, {request.details.province}
                  </small>
                </dd>
              </div>
              <div>
                <dt>Scheduled appointment</dt>
                <dd>
                  {formatTime(request.starts_at, request.timezone)}
                  <small>
                    Until {formatTime(request.ends_at, request.timezone)} ·{" "}
                    {request.timezone}
                  </small>
                </dd>
              </div>
              <div>
                <dt>Inspection reference</dt>
                <dd className="bk-reference">{request.id}</dd>
              </div>
            </dl>
            <p className="bk-start-scope">{serviceSummary(request.details)}</p>
            <fieldset disabled={busy} className="bk-start-checks">
              <legend>Before starting, confirm:</legend>
              {START_CHECKS.map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={!!checks[key]}
                    onChange={(e) =>
                      setChecks({ ...checks, [key]: e.target.checked })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            {outside && (
              <div className="bk-start-warning">
                <p>
                  <AlertTriangle size={17} /> You are starting before the
                  scheduled time, more than 30 minutes late, or after the
                  scheduled end.
                </p>
                <label>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={!!checks.outsideAcknowledged}
                    onChange={(e) =>
                      setChecks({
                        ...checks,
                        outsideAcknowledged: e.target.checked,
                      })
                    }
                  />{" "}
                  I acknowledge the timing difference and am ready to begin.
                </label>
              </div>
            )}
            {error && (
              <p className="bk-error" role="alert">
                {error}
              </p>
            )}
          </div>
          <footer>
            <button type="button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button
              className="bk-primary"
              disabled={busy || !readyToStart(checks, outside)}
            >
              {busy ? "Starting…" : "Start inspection"}
            </button>
          </footer>
        </form>
      ) : (
        <>
          <div className="bk-start-body">
            <p className="bk-report-intro">
              {mode === "replace"
                ? "Choose how to prepare the new report. The client keeps the current report until you submit the new one."
                : "Your inspection is in progress. How would you like to prepare the report?"}
            </p>
            <div className="bk-report-options">
              <button
                onClick={onGenerate}
                aria-describedby="generate-report-status"
              >
                <FileText size={30} />
                <strong>
                  {kind === "professional"
                    ? "Generate professional report"
                    : "Generate report"}
                </strong>
                <small id="generate-report-status">
                  {kind === "professional"
                    ? "Written with AI on the report page"
                    : "Checklist with photos and comments"}
                </small>
              </button>
              <button onClick={onUpload}>
                <FileUp size={30} />
                <strong>
                  {kind === "professional"
                    ? "Upload professional report"
                    : "Upload custom basic report"}
                </strong>
                <small>Upload your completed PDF · Up to 10 MB</small>
              </button>
            </div>
            <p className="bk-start-scope">
              {mode === "replace"
                ? "Submitting the new report replaces the one the client sees now and deletes the old file."
                : "You can return to these options at any time using Add inspection report. Uploading and delivering the final report will complete the inspection."}
            </p>
          </div>
          <footer>
            <button onClick={onClose}>Back to inspection</button>
          </footer>
        </>
      )}
    </dialog>
  );
}

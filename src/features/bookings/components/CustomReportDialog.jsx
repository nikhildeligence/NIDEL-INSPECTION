import React, { useEffect, useRef, useState } from "react";
import {
  UploadCloud,
  FileText,
  Trash2,
  X,
  Download,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react";
import { validateReportFile } from "../model/report-file.js";
export default function CustomReportDialog({
  request,
  replacing = false,
  kind = "basic",
  api,
  onDelivered,
  onClose,
  onFinish,
}) {
  // The same dialog uploads the basic report or the professional report.
  const name = kind === "professional" ? "professional" : "basic",
    Name = name[0].toUpperCase() + name.slice(1);
  const dialog = useRef(null),
    input = useRef(null),
    selection = useRef(0),
    submitting = useRef(false);
  const [file, setFile] = useState(null),
    [url, setUrl] = useState(""),
    [stage, setStage] = useState("upload"),
    [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(false),
    [phase, setPhase] = useState(""),
    [error, setError] = useState(""),
    [dragging, setDragging] = useState(false);
  useEffect(() => {
    const previous = document.activeElement,
      element = dialog.current;
    element.showModal();
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- counter on purpose: cancels file checks still running
      selection.current++;
      element.close();
      previous?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const link = URL.createObjectURL(file);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [file]);
  async function choose(list) {
    if (submitting.current) return;
    const token = ++selection.current;
    setError("");
    setDragging(false);
    if (list.length !== 1) {
      setChecking(false);
      setError("Choose one final PDF report.");
      return;
    }
    setChecking(true);
    try {
      await validateReportFile(list[0]);
      if (token === selection.current) {
        setFile(list[0]);
        setStage("upload");
      }
    } catch (e) {
      if (token === selection.current) setError(e.message);
    } finally {
      if (token === selection.current) setChecking(false);
    }
  }
  function close() {
    if (!submitting.current) onClose();
  }
  async function submit() {
    if (!file || submitting.current || checking) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setPhase("Uploading report…");
    try {
      const next =
        kind === "professional"
          ? await api.uploadProfessionalReport(request, file, setPhase)
          : await api.uploadReport(request, file, setPhase);
      onDelivered(next);
      setStage("success");
    } catch (e) {
      setError(
        e.message ||
          "Submission failed. Your report has not been confirmed as delivered. Please try again.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
      setPhase("");
    }
  }
  return (
    <dialog
      ref={dialog}
      className={
        "bk-start-dialog bk-root bk-custom-report " +
        (stage === "preview" ? "bk-report-preview-dialog" : "")
      }
      aria-labelledby="custom-report-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="custom-report-title">
          {stage === "preview"
            ? `${Name} report preview`
            : stage === "success"
              ? replacing
                ? `${Name} report replaced`
                : `${Name} report sent`
              : replacing
                ? `Replace with a custom ${name} report`
                : name === "basic"
                  ? "Upload custom basic report"
                  : "Upload professional report"}
        </h2>
        <div className="bk-report-header-actions">
          {stage === "preview" && url && (
            <a href={url} download={file.name}>
              <Download size={15} /> Download
            </a>
          )}
          <button
            aria-label="Close report dialog"
            disabled={busy}
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
      </header>
      {stage === "success" ? (
        <>
          <div className="bk-report-success" role="status">
            <CheckCircle2 size={46} />
            <h3>
              {replacing
                ? `Custom ${name} report sent to the client`
                : `Custom ${name} report sent successfully`}
            </h3>
            <p>
              {replacing
                ? "The client now sees the new report. The previous file has been removed."
                : "The client can now access the report."}
              <br />
              This inspection is marked Completed.
            </p>
          </div>
          <footer>
            <button className="bk-primary" onClick={onFinish || close}>
              {onFinish ? "Back to inspection" : "Close"}
            </button>
          </footer>
        </>
      ) : (
        <>
          <div className="bk-start-body">
            {stage === "preview" ? (
              <>
                <iframe
                  className="bk-pdf-preview"
                  src={url}
                  title={"Preview of " + file.name}
                />
                <p className="bk-preview-fallback">
                  If the preview isn’t supported on your device,{" "}
                  <a href={url} target="_blank" rel="noreferrer">
                    open the PDF
                  </a>{" "}
                  or download it above.
                </p>
              </>
            ) : (
              <>
                <div
                  className={
                    "bk-report-drop " + (dragging ? "is-dragging" : "")
                  }
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!busy) setDragging(true);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget))
                      setDragging(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!busy) choose(Array.from(e.dataTransfer.files));
                  }}
                >
                  <input
                    ref={input}
                    type="file"
                    accept="application/pdf,.pdf"
                    hidden
                    disabled={busy || checking}
                    onChange={(e) => {
                      if (e.target.files?.length)
                        choose(Array.from(e.target.files));
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="bk-report-drop-button"
                    disabled={busy || checking}
                    onClick={() => input.current?.click()}
                  >
                    <UploadCloud size={30} />
                    <strong>
                      {checking
                        ? "Checking PDF…"
                        : "Click to upload or drag and drop"}
                    </strong>
                    <small>PDF · Maximum 10 MB</small>
                  </button>
                  {file && (
                    <div className="bk-report-file">
                      <FileText size={22} />
                      <div>
                        <strong>{file.name}</strong>
                        <small>
                          {file.size < 1048576
                            ? `${Math.max(1, Math.round(file.size / 1024))} KB`
                            : `${(file.size / 1048576).toFixed(1)} MB`}{" "}
                          · {busy ? "Submitting" : "Ready to submit"}
                        </small>
                      </div>
                      <button
                        type="button"
                        aria-label="Remove selected report"
                        disabled={busy || checking}
                        onClick={() => {
                          selection.current++;
                          setFile(null);
                          setError("");
                        }}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  )}
                  {busy && (
                    <div className="bk-report-progress">
                      <progress aria-label={phase} />
                      <span role="status">{phase}</span>
                    </div>
                  )}
                </div>
                <p className="bk-report-submit-note">
                  {replacing
                    ? "Submitting replaces the report the client sees now."
                    : "Submitting shares the final report with the client and completes this inspection."}
                </p>
              </>
            )}
            {error && (
              <p className="bk-error" role="alert">
                {error}
              </p>
            )}
          </div>
          <footer>
            {stage === "preview" ? (
              <button disabled={busy} onClick={() => setStage("upload")}>
                <ArrowLeft size={15} /> Back to upload
              </button>
            ) : (
              <button
                disabled={!file || !url || busy || checking}
                onClick={() => setStage("preview")}
              >
                Preview
              </button>
            )}
            <button
              className="bk-primary"
              disabled={!file || busy || checking}
              onClick={submit}
            >
              {busy ? "Sending…" : "Send to client"}
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}

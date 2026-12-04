/*
REPORTS (final step, on the Overview page): what the inspector can do with the
two reports once the details are reviewed.
- Basic report: see it, send it to the client, upload a custom one, replace it.
- Professional report: written with AI from the same details (reviewed before sending),
  sent to the client, uploaded, or replaced.
*/
import React from "react";
import {
  Eye,
  FileText,
  FileUp,
  RefreshCw,
  Send,
  Sparkles,
  WandSparkles,
} from "lucide-react";

export default function ReportTypes({
  sent,
  missing,
  seeing,
  onSee,
  onSend,
  onUpload,
  onReplace,
  pro = {},
}) {
  const proState = pro.sent
    ? ["Sent to client", " is-sent"]
    : pro.draft
      ? ["Draft ready", " is-draft"]
      : ["Not written yet", ""];
  return (
    <section className="rb-final" aria-labelledby="rb-final-title">
      <div className="rb-final-head">
        <h2 id="rb-final-title">Reports</h2>
        <p>
          {missing
            ? `${missing} section${missing === 1 ? "" : "s"} still need${missing === 1 ? "s" : ""} attention. You can look at the basic report now; finish them before sending it.`
            : "Everything is entered. Check the details below, then choose what to do with each report."}
        </p>
      </div>
      <div className="rb-final-grid">
        <article className="rb-report-card" aria-labelledby="rb-basic-title">
          <div className="rb-report-head">
            <span className="rb-report-icon" aria-hidden="true">
              <FileText size={18} />
            </span>
            <div>
              <h3 id="rb-basic-title">
                Basic report
                <span className={"rb-report-state" + (sent ? " is-sent" : "")}>
                  {sent ? "Sent to client" : "Not sent yet"}
                </span>
              </h3>
              <p>Made from the details you entered on these pages.</p>
            </div>
          </div>
          <div className="rb-report-actions">
            <button type="button" disabled={Boolean(seeing)} onClick={onSee}>
              <Eye size={16} /> {seeing || "See basic report"}
            </button>
            <button
              type="button"
              className={sent ? "" : "rb-primary"}
              disabled={sent}
              onClick={onSend}
            >
              <Send size={16} /> Send basic report to client
              {sent && <small>Already sent</small>}
            </button>
            <button type="button" onClick={onUpload}>
              <FileUp size={16} /> Upload custom basic report
            </button>
            <button
              type="button"
              className={sent ? "rb-primary" : ""}
              disabled={!sent}
              onClick={onReplace}
            >
              <RefreshCw size={16} /> Replace basic report
              {!sent && <small>After it is sent</small>}
            </button>
          </div>
        </article>
        <article
          className="rb-report-card is-pro"
          aria-labelledby="rb-pro-title"
        >
          <div className="rb-report-head">
            <span className="rb-report-icon is-pro" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <div>
              <h3 id="rb-pro-title">
                Professional report
                <span className={"rb-report-state" + proState[1]}>
                  {proState[0]}
                </span>
              </h3>
              <p id="rb-pro-note">
                A complete, client-ready report written with AI, or one you
                upload.
              </p>
            </div>
          </div>
          <div className="rb-report-actions">
            <button
              type="button"
              className={
                !pro.draft && !pro.sent && !missing ? "rb-primary" : ""
              }
              disabled={!pro.writing && !pro.draft && missing > 0}
              onClick={pro.onGenerate}
            >
              <WandSparkles size={16} />{" "}
              {pro.writing
                ? "Writing professional report…"
                : "Generate professional report"}
              {!pro.writing &&
                (pro.draft ? (
                  <small>Review draft</small>
                ) : missing > 0 ? (
                  <small>Finish all sections first</small>
                ) : null)}
            </button>
            <button
              type="button"
              className={pro.draft && !pro.sent ? "rb-primary" : ""}
              disabled={!pro.draft || pro.sent}
              onClick={pro.onSend}
            >
              <Send size={16} /> Send professional report to client
              {pro.sent ? (
                <small>Already sent</small>
              ) : (
                !pro.draft && <small>Generate it first</small>
              )}
            </button>
            <button type="button" onClick={pro.onUpload}>
              <FileUp size={16} /> Upload professional report
            </button>
            <button
              type="button"
              className={pro.sent && pro.draft ? "rb-primary" : ""}
              disabled={!pro.sent}
              onClick={pro.onReplace}
            >
              <RefreshCw size={16} /> Replace professional report
              {!pro.sent && <small>After it is sent</small>}
            </button>
          </div>
        </article>
      </div>
    </section>
  );
}

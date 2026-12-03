/*
REPORTS (final step, on the Overview page): what the inspector can do with the
two reports once the details are reviewed.
- Basic report: see it, send it to the client, upload a custom one, replace it.
- Professional report: generate, send to the client, upload or replace. Shown, but not available yet.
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
}) {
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
                <span className="rb-soon">Coming soon</span>
              </h3>
              <p id="rb-pro-note">
                A complete, client-ready report written with AI, or one you
                upload.
              </p>
            </div>
          </div>
          <div className="rb-report-actions">
            <button type="button" disabled aria-describedby="rb-pro-note">
              <WandSparkles size={16} /> Generate professional report
            </button>
            <button type="button" disabled aria-describedby="rb-pro-note">
              <Send size={16} /> Send professional report to client
            </button>
            <button type="button" disabled aria-describedby="rb-pro-note">
              <FileUp size={16} /> Upload professional report
            </button>
            <button type="button" disabled aria-describedby="rb-pro-note">
              <RefreshCw size={16} /> Replace professional report
            </button>
          </div>
        </article>
      </div>
    </section>
  );
}

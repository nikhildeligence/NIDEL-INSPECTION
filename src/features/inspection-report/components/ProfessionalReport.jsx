/*
PROFESSIONAL REPORT DIALOGS (report page, Overview):
- ProfessionalReportDialog: while the AI writes (a few minutes on the free plan),
  then the review screen where the inspector reads and corrects every section.
- ProfessionalSendDialog: confirm, build the professional PDF and send it to the client.
Ratings come from the inspector and are shown, not edited, here.
*/
import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Plus,
  Trash2,
  WandSparkles,
} from "lucide-react";
import { Modal } from "./ReportDialogs.jsx";
import { ratingLabel } from "../model/report-model.js";
import {
  PRIORITIES,
  emptyFinding,
  refreshSummary,
} from "../model/professional-report.js";

const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};

// Ticks once a second while the AI is writing.
function useElapsed(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return since ? now - since : 0;
}

export function ProfessionalReportDialog({
  request,
  pro,
  writingSince,
  error,
  changes,
  previewing,
  saving,
  onWrite,
  onSave,
  onPreview,
  onClose,
}) {
  const elapsed = useElapsed(writingSince);
  const [edit, setEdit] = useState(pro);
  const [dirty, setDirty] = useState(false);
  // A newly written report replaces what is on screen.
  useEffect(() => {
    setEdit(pro);
    setDirty(false);
  }, [pro]);
  const changed = (next) => {
    setEdit(next);
    setDirty(true);
  };
  const setSection = (id, patch) =>
    changed({
      ...edit,
      sections: edit.sections.map((s) =>
        s.id === id ? { ...s, ...patch } : s,
      ),
    });
  const setFinding = (s, i, patch) =>
    setSection(s.id, {
      findings: s.findings.map((f, j) => (j === i ? { ...f, ...patch } : f)),
    });
  const groups = useMemo(() => {
    const out = [];
    for (const s of edit?.sections || []) {
      const last = out.at(-1);
      if (last && last.title === s.category) last.sections.push(s);
      else out.push({ title: s.category, sections: [s] });
    }
    return out;
  }, [edit]);
  function close() {
    if (
      dirty &&
      !window.confirm("You have changes that are not saved. Close anyway?")
    )
      return;
    onClose();
  }
  const writing = Boolean(writingSince);
  const stale = changes && changes.added + changes.removed + changes.rerated;

  if (writing || !edit)
    return (
      <Modal
        title="Professional report"
        onClose={onClose}
        footer={
          <>
            <button type="button" onClick={onClose}>
              Close
            </button>
            {!writing && (
              <button type="button" className="rb-primary" onClick={onWrite}>
                <WandSparkles size={16} /> {error ? "Try again" : "Write it"}
              </button>
            )}
          </>
        }
      >
        {writing ? (
          <div className="rb-pro-writing" role="status">
            <WandSparkles size={40} />
            <h3>Writing the professional report… {clock(elapsed)}</h3>
            <p>
              The AI is writing every section from your findings. On the free AI
              plan this takes about 3 to 4 minutes.
            </p>
            <progress aria-label="Writing the professional report" />
            <p>
              You can close this window and keep working.{" "}
              <strong>Keep this page open</strong>; it tells you when the report
              is ready to review.
            </p>
          </div>
        ) : (
          <div className="rb-pro-writing">
            <WandSparkles size={40} />
            <h3>Write the professional report with AI</h3>
            <p>
              The AI turns your ratings, answers, comments and notes for{" "}
              {request.details?.address || "this property"} into a client-ready
              report. You review and correct it before anything is sent.
            </p>
          </div>
        )}
        {error && (
          <p className="rb-error" role="alert">
            {error}
          </p>
        )}
      </Modal>
    );

  return (
    <Modal
      wide
      title={
        "Review professional report" +
        (request.report_number ? " · " + request.report_number : "")
      }
      busy={saving}
      onClose={close}
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (
                window.confirm(
                  "Write the whole report again with AI? Your changes here will be replaced.",
                )
              )
                onWrite();
            }}
          >
            <WandSparkles size={16} /> Write again with AI
          </button>
          <button
            type="button"
            disabled={Boolean(previewing) || saving}
            onClick={() => onPreview(refreshSummary(edit))}
          >
            <Eye size={16} /> {previewing || "Preview PDF"}
          </button>
          <button
            type="button"
            className="rb-primary"
            disabled={!dirty || saving}
            onClick={async () => {
              if (await onSave(refreshSummary(edit))) setDirty(false);
            }}
          >
            {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
          </button>
        </>
      }
    >
      <div className="rb-callout rb-callout-warning">
        <AlertTriangle size={20} />
        <div>
          <strong>Written by AI from your findings. Read every part.</strong>
          <p>
            Correct anything that is wrong before you send it; your name is on
            this report. Ratings come from your inspection and cannot be changed
            here.
          </p>
          {stale > 0 && (
            <p>
              The inspection changed after this was written (
              {[
                changes.added && changes.added + " added",
                changes.removed && changes.removed + " removed",
                changes.rerated && changes.rerated + " re-rated",
              ]
                .filter(Boolean)
                .join(", ")}{" "}
              section{stale === 1 ? "" : "s"}). Write it again to include the
              changes.
            </p>
          )}
          {edit.notes?.length > 0 && (
            <ul>
              {edit.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {error && (
        <p className="rb-error" role="alert">
          {error}
        </p>
      )}
      <section className="rb-pro-part" aria-label="Summary">
        <h3>Summary</h3>
        <label className="rb-field">
          <span>Overview for the client</span>
          <textarea
            rows={5}
            value={edit.summary?.overview || ""}
            onChange={(e) =>
              changed({
                ...edit,
                summary: { ...edit.summary, overview: e.target.value },
              })
            }
          />
        </label>
      </section>
      {groups.map((group) => (
        <section
          key={group.title}
          className="rb-pro-part"
          aria-label={group.title}
        >
          <h3>{group.title}</h3>
          {group.sections.map((s) => (
            <article key={s.id} className="rb-pro-section">
              <header>
                <h4>{s.title}</h4>
                <span className={"rb-pill is-" + s.rating}>
                  {ratingLabel(s.rating)}
                </span>
              </header>
              <label className="rb-field">
                <span>Description</span>
                <textarea
                  rows={2}
                  value={s.description || ""}
                  onChange={(e) =>
                    setSection(s.id, { description: e.target.value })
                  }
                />
              </label>
              {(s.findings || []).map((f, i) => (
                <fieldset key={i} className="rb-pro-finding">
                  <legend>Finding {i + 1}</legend>
                  <label className="rb-field">
                    <span>Urgency</span>
                    <select
                      value={f.priority}
                      onChange={(e) =>
                        setFinding(s, i, { priority: e.target.value })
                      }
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="rb-field">
                    <span>Specialist to call</span>
                    <input
                      value={f.specialist || ""}
                      placeholder="e.g. Licensed electrician"
                      onChange={(e) =>
                        setFinding(s, i, { specialist: e.target.value })
                      }
                    />
                  </label>
                  <label className="rb-field rb-pro-wide">
                    <span>What was seen</span>
                    <textarea
                      rows={2}
                      value={f.observation || ""}
                      onChange={(e) =>
                        setFinding(s, i, { observation: e.target.value })
                      }
                    />
                  </label>
                  <label className="rb-field rb-pro-wide">
                    <span>Why it matters</span>
                    <textarea
                      rows={2}
                      value={f.implication || ""}
                      onChange={(e) =>
                        setFinding(s, i, { implication: e.target.value })
                      }
                    />
                  </label>
                  <label className="rb-field rb-pro-wide">
                    <span>What to do</span>
                    <textarea
                      rows={2}
                      value={f.recommendation || ""}
                      onChange={(e) =>
                        setFinding(s, i, { recommendation: e.target.value })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="rb-pro-remove"
                    onClick={() =>
                      setSection(s.id, {
                        findings: s.findings.filter((_, j) => j !== i),
                      })
                    }
                  >
                    <Trash2 size={15} /> Remove finding
                  </button>
                </fieldset>
              ))}
              {s.rating !== "not_inspected" && (
                <button
                  type="button"
                  className="rb-pro-add"
                  onClick={() =>
                    setSection(s.id, {
                      findings: [...(s.findings || []), emptyFinding()],
                    })
                  }
                >
                  <Plus size={15} /> Add finding
                </button>
              )}
              <label className="rb-field">
                <span>Limitations</span>
                <textarea
                  rows={1}
                  value={s.limitations || ""}
                  onChange={(e) =>
                    setSection(s.id, { limitations: e.target.value })
                  }
                />
              </label>
            </article>
          ))}
        </section>
      ))}
    </Modal>
  );
}

export function ProfessionalSendDialog({
  request,
  pro,
  replacing,
  stage,
  phase,
  error,
  onSubmit,
  onClose,
  onFinish,
}) {
  const busy = stage === "working";
  const counts = pro?.summary?.counts || {};
  if (stage === "done")
    return (
      <Modal
        title={
          replacing
            ? "Professional report replaced"
            : "Professional report sent"
        }
        onClose={onClose}
        footer={
          <button type="button" className="rb-primary" onClick={onFinish}>
            Back to inspection
          </button>
        }
      >
        <div className="rb-success" role="status">
          <CheckCircle2 size={48} />
          <h3>
            {replacing
              ? "The client now sees the new professional report"
              : "Professional report sent to " + request.client_name}
          </h3>
          <p>
            {replacing
              ? "The previous file has been removed."
              : "The client can open the PDF from their workspace."}{" "}
            This inspection is marked Completed. Your reviewed draft stays
            saved.
          </p>
        </div>
      </Modal>
    );
  return (
    <Modal
      title={
        replacing
          ? "Replace the client's professional report?"
          : "Send professional report?"
      }
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="rb-primary"
            disabled={busy}
            onClick={onSubmit}
          >
            {busy
              ? "Working…"
              : replacing
                ? "Replace professional report"
                : "Send professional report"}
          </button>
        </>
      }
    >
      <p>
        {replacing
          ? "A new professional PDF is created from your reviewed draft and replaces the one the client sees now."
          : `A professional PDF is created from your reviewed draft and sent to ${request.client_name}. The inspection is then marked Completed.`}
      </p>
      <dl className="rb-stat-row">
        <div className="is-defective">
          <dt>Defective</dt>
          <dd>{counts.defective || 0}</dd>
        </div>
        <div className="is-marginal">
          <dt>Marginal</dt>
          <dd>{counts.marginal || 0}</dd>
        </div>
        <div className="is-pass">
          <dt>Passed</dt>
          <dd>{counts.pass || 0}</dd>
        </div>
        <div>
          <dt>Not inspected</dt>
          <dd>{counts.notInspected || 0}</dd>
        </div>
        <div>
          <dt>Safety items</dt>
          <dd>{pro?.summary?.safety?.length || 0}</dd>
        </div>
      </dl>
      {busy && (
        <div className="rb-progress" role="status">
          <progress aria-label={phase} />
          <span>{phase}</span>
        </div>
      )}
      {error && (
        <p className="rb-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

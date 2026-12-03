import React, { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import ReportIcon from "./ReportIcon.jsx";
import { newCategory, newSection } from "../model/report-model.js";

// Shared modal built on <dialog>: focus is trapped and Escape closes it.
export function Modal({
  title,
  onClose,
  busy = false,
  children,
  footer,
  wide,
}) {
  const ref = useRef(null),
    id = useId();
  useEffect(() => {
    const previous = document.activeElement,
      element = ref.current;
    element.showModal();
    return () => {
      element.close();
      previous?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"rb-root rb-modal" + (wide ? " rb-modal-wide" : "")}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="rb-icon-button"
          aria-label="Close"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="rb-modal-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  );
}

export function AddSectionDialog({ category, available, onAdd, onClose }) {
  const [mode, setMode] = useState(available.length ? "checklist" : "custom"),
    [picked, setPicked] = useState(new Set()),
    [name, setName] = useState(""),
    [helper, setHelper] = useState("");
  const ready = mode === "checklist" ? picked.size > 0 : name.trim().length > 1;
  function add(e) {
    e?.preventDefault();
    if (!ready) return;
    onAdd(
      mode === "checklist"
        ? available
            .filter((s) => picked.has(s.id))
            .map((s) => structuredClone(s))
        : [newSection(name, helper)],
    );
  }
  return (
    <Modal
      title={"Add a section to " + category.title}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="rb-primary"
            disabled={!ready}
            onClick={add}
          >
            {mode === "checklist" && picked.size > 1
              ? `Add ${picked.size} sections`
              : "Add section"}
          </button>
        </>
      }
    >
      {available.length > 0 && (
        <div className="rb-segmented" role="tablist" aria-label="Section type">
          {[
            ["checklist", "From the checklist"],
            ["custom", "Your own section"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={mode === key ? "is-active" : ""}
              onClick={() => setMode(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {mode === "checklist" ? (
        <ul className="rb-pick-list">
          {available.map((s) => (
            <li key={s.id}>
              <label>
                <input
                  type="checkbox"
                  checked={picked.has(s.id)}
                  onChange={(e) => {
                    const next = new Set(picked);
                    e.target.checked ? next.add(s.id) : next.delete(s.id);
                    setPicked(next);
                  }}
                />
                <span className="rb-pick-icon">
                  <ReportIcon name={s.icon} />
                </span>
                <span>
                  <strong>{s.title}</strong>
                  <small>{s.subtitle}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <form className="rb-stack" onSubmit={add}>
          <label className="rb-field">
            <span>
              Section name <em aria-hidden="true">*</em>
            </span>
            <input
              autoFocus
              required
              maxLength={80}
              value={name}
              placeholder="e.g. Swimming pool"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="rb-field">
            <span>Helping text (optional)</span>
            <input
              maxLength={160}
              value={helper}
              placeholder="e.g. Pump, filter, fencing and safety covers"
              onChange={(e) => setHelper(e.target.value)}
            />
          </label>
          <p className="rb-muted">
            Your section gets a rating, a description and photo upload. Add your
            own dropdown answers later from any field.
          </p>
        </form>
      )}
    </Modal>
  );
}

export function AddCategoryDialog({ available, onAdd, onClose }) {
  const [choice, setChoice] = useState(available[0]?.id || "custom"),
    [name, setName] = useState("");
  const ready = choice !== "custom" || name.trim().length > 1;
  function add(e) {
    e?.preventDefault();
    if (!ready) return;
    const template = available.find((c) => c.id === choice);
    onAdd(
      template
        ? {
            id: template.id,
            title: template.title,
            icon: template.icon,
            sections: structuredClone(template.sections),
          }
        : newCategory(name),
    );
  }
  return (
    <Modal
      title="Add a category"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="rb-primary"
            disabled={!ready}
            onClick={add}
          >
            Add category
          </button>
        </>
      }
    >
      <form className="rb-stack" onSubmit={add}>
        <fieldset className="rb-choice-list">
          <legend className="rb-sr-only">Category</legend>
          {available.map((c) => (
            <label key={c.id} className={choice === c.id ? "is-active" : ""}>
              <input
                type="radio"
                name="category"
                checked={choice === c.id}
                onChange={() => setChoice(c.id)}
              />
              <span className="rb-pick-icon">
                <ReportIcon name={c.icon} />
              </span>
              <span>
                <strong>{c.title}</strong>
                <small>{c.sections.length} checklist sections</small>
              </span>
            </label>
          ))}
          <label className={choice === "custom" ? "is-active" : ""}>
            <input
              type="radio"
              name="category"
              checked={choice === "custom"}
              onChange={() => setChoice("custom")}
            />
            <span className="rb-pick-icon">
              <ReportIcon name="ClipboardList" />
            </span>
            <span>
              <strong>Your own category</strong>
              <small>Start empty and add your own sections</small>
            </span>
          </label>
        </fieldset>
        {choice === "custom" && (
          <label className="rb-field">
            <span>
              Category name <em aria-hidden="true">*</em>
            </span>
            <input
              autoFocus
              required
              maxLength={60}
              value={name}
              placeholder="e.g. Outbuildings"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
      </form>
    </Modal>
  );
}

export function SubmitDialog({
  request,
  stats,
  progress,
  replacing,
  stage,
  phase,
  error,
  onSubmit,
  onReview,
  onClose,
  onFinish,
}) {
  const busy = stage === "working";
  const incomplete = progress.missing.length > 0;
  if (stage === "done")
    return (
      <Modal
        title={replacing ? "Basic report replaced" : "Basic report submitted"}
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
              ? "The client now sees the new basic report"
              : "Basic report sent to " + request.client_name}
          </h3>
          <p>
            {replacing
              ? "The previous report file has been removed."
              : "The client can open the PDF from their workspace."}{" "}
            This inspection is marked Completed. Your draft stays saved if you
            need to change something later.
          </p>
        </div>
      </Modal>
    );
  return (
    <Modal
      title={
        replacing
          ? "Replace the client's basic report?"
          : "Submit basic report?"
      }
      busy={busy}
      onClose={onClose}
      footer={
        incomplete ? (
          <>
            <button type="button" onClick={onClose}>
              Keep editing
            </button>
            <button type="button" className="rb-primary" onClick={onReview}>
              Review what's missing
            </button>
          </>
        ) : (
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
                  ? "Replace basic report"
                  : "Submit basic report"}
            </button>
          </>
        )
      }
    >
      {incomplete ? (
        <div className="rb-callout rb-callout-warning">
          <AlertTriangle size={20} />
          <div>
            <strong>
              {progress.missing.length} section
              {progress.missing.length === 1 ? " needs" : "s need"} attention
              before you can submit
            </strong>
            <ul>
              {progress.missing.slice(0, 5).map((m) => (
                <li key={m.section.id}>
                  {m.category.title} › {m.section.title}: {m.issues[0]}
                </li>
              ))}
              {progress.missing.length > 5 && (
                <li>and {progress.missing.length - 5} more</li>
              )}
            </ul>
          </div>
        </div>
      ) : (
        <>
          <p>
            {replacing
              ? "A new basic PDF is created from your findings and replaces the report the client sees now."
              : `A basic PDF is created from your findings and sent to ${request.client_name}. The inspection is then marked Completed.`}
          </p>
          <dl className="rb-stat-row">
            <div className="is-defective">
              <dt>Defective</dt>
              <dd>{stats.defective}</dd>
            </div>
            <div className="is-marginal">
              <dt>Marginal</dt>
              <dd>{stats.marginal}</dd>
            </div>
            <div className="is-pass">
              <dt>Passed</dt>
              <dd>{stats.passed}</dd>
            </div>
            <div>
              <dt>Not inspected</dt>
              <dd>{stats.notInspected}</dd>
            </div>
            <div>
              <dt>Photos</dt>
              <dd>{stats.photos}</dd>
            </div>
          </dl>
          {busy && (
            <div className="rb-progress" role="status">
              <progress aria-label={phase} />
              <span>{phase}</span>
            </div>
          )}
        </>
      )}
      {error && (
        <p className="rb-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

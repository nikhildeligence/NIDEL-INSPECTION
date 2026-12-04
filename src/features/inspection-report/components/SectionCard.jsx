import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  CircleAlert,
  Loader2,
  Plus,
  SkipForward,
  Trash2,
  WandSparkles,
  X,
} from "lucide-react";
import ReportIcon from "./ReportIcon.jsx";
import { MediaPanel } from "./MediaPanel.jsx";
import { suggestedComments } from "../model/report-model.js";
import {
  NOT_INSPECTED_REASONS,
  RATINGS,
  URGENCY,
} from "../model/report-templates.js";

const ADD = "__add_option__";
// "AFCI protection" stays as is; "Overall condition" becomes "overall condition".
const lower = (label) =>
  label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

function RatingChips({ value, onChange, choices = RATINGS, label, small }) {
  return (
    <div
      className={"rb-rating" + (small ? " is-small" : "")}
      role="radiogroup"
      aria-label={label}
    >
      {choices.map((r) => (
        <button
          key={r.id}
          type="button"
          role="radio"
          aria-checked={value === r.id}
          className={
            "rb-chip is-" + r.id + (value === r.id ? " is-selected" : "")
          }
          onClick={() => onChange(r.id)}
        >
          <span className="rb-chip-dot" aria-hidden="true" />
          {r.label}
        </button>
      ))}
    </div>
  );
}

function SelectField({ id, field, value, options, onValue, onAddOption }) {
  const [adding, setAdding] = useState(false),
    [text, setText] = useState("");
  const list =
    value && !options.includes(value) ? [...options, value] : options;
  function add(e) {
    e.preventDefault();
    const option = text.trim();
    if (!option) return;
    onAddOption(option);
    onValue(option);
    setText("");
    setAdding(false);
  }
  if (adding)
    return (
      <form className="rb-add-option" onSubmit={add}>
        <input
          id={id}
          autoFocus
          maxLength={80}
          value={text}
          placeholder="Type your option"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setAdding(false);
            }
          }}
        />
        <button
          type="submit"
          className="rb-primary rb-small"
          disabled={!text.trim()}
        >
          Add
        </button>
        <button
          type="button"
          className="rb-small"
          onClick={() => setAdding(false)}
        >
          Cancel
        </button>
      </form>
    );
  return (
    <select
      id={id}
      value={value || ""}
      className={value ? "" : "is-empty"}
      onChange={(e) =>
        e.target.value === ADD ? setAdding(true) : onValue(e.target.value)
      }
    >
      <option value="" disabled>
        Select {lower(field.label)}
      </option>
      {list.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
      <option value={ADD}>+ Add your own option…</option>
    </select>
  );
}

function Field({ section, field, value, options, onValue, onAddOption }) {
  const id = `${section.id}-${field.key}`;
  const label = (
    <>
      {field.label}
      {field.required && <em aria-hidden="true">*</em>}
    </>
  );
  if (field.type === "yesno" || field.type === "rating")
    return (
      <div className="rb-field" role="group" aria-labelledby={id + "-label"}>
        <span id={id + "-label"}>{label}</span>
        {field.type === "yesno" ? (
          <div
            className="rb-yesno"
            role="radiogroup"
            aria-labelledby={id + "-label"}
          >
            {[
              ["yes", "Yes"],
              ["no", "No"],
            ].map(([v, text]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={value === v}
                className={value === v ? "is-selected" : ""}
                onClick={() => onValue(v)}
              >
                <span className="rb-radio" aria-hidden="true" />
                {text}
              </button>
            ))}
          </div>
        ) : (
          <RatingChips
            small
            label={field.label}
            value={value}
            choices={RATINGS.slice(0, 3)}
            onChange={onValue}
          />
        )}
      </div>
    );
  return (
    <label className="rb-field" htmlFor={id}>
      <span>{label}</span>
      {field.type === "select" ? (
        <SelectField
          id={id}
          field={field}
          value={value}
          options={options}
          onValue={onValue}
          onAddOption={onAddOption}
        />
      ) : (
        <span className={field.unit ? "rb-unit-input" : "rb-plain-input"}>
          <input
            id={id}
            type={field.type === "number" ? "number" : "text"}
            min={field.type === "number" ? 0 : undefined}
            step="any"
            maxLength={120}
            value={value ?? ""}
            placeholder={field.placeholder || "Enter " + lower(field.label)}
            onChange={(e) => onValue(e.target.value)}
          />
          {field.unit && <span>{field.unit}</span>}
        </span>
      )}
    </label>
  );
}

// Comments picked on site (or here). Empty when nothing was noted.
function Comments({ section, value, choices, onChange, onOwnComment }) {
  const [adding, setAdding] = useState(false),
    [text, setText] = useState("");
  const picked = value.comments || [];
  const set = (list) => onChange({ comments: list });
  const listId = section.id + "-comment-choices";
  function add(e) {
    e.preventDefault();
    const comment = text.trim().slice(0, 120);
    if (!comment) return;
    if (!picked.includes(comment)) set([...picked, comment]);
    if (!suggestedComments(section).includes(comment)) onOwnComment(comment);
    setText("");
    setAdding(false);
  }
  return (
    <div className="rb-comments">
      <span className="rb-comments-label">Comments</span>
      {picked.length > 0 && (
        <ul aria-label={"Comments for " + section.title}>
          {picked.map((c) => (
            <li key={c}>
              {c}
              <button
                type="button"
                aria-label={"Remove comment " + c}
                onClick={() => set(picked.filter((x) => x !== c))}
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form className="rb-add-option" onSubmit={add}>
          <input
            autoFocus
            list={listId}
            maxLength={120}
            value={text}
            placeholder="Pick a suggestion or type your own"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setAdding(false);
              }
            }}
          />
          <datalist id={listId}>
            {choices
              .filter((c) => !picked.includes(c))
              .map((c) => (
                <option key={c} value={c} />
              ))}
          </datalist>
          <button
            type="submit"
            className="rb-primary rb-small"
            disabled={!text.trim()}
          >
            Add
          </button>
          <button
            type="button"
            className="rb-small"
            onClick={() => setAdding(false)}
          >
            Cancel
          </button>
        </form>
      ) : (
        <button
          type="button"
          className="rb-link rb-add-comment"
          onClick={() => setAdding(true)}
        >
          <Plus size={14} /> Add comment
        </button>
      )}
    </div>
  );
}

// "Generate AI description": asks the n8n workflow for a draft and shows it for
// review. The description only changes when the inspector chooses to use it.
// When the free Groq plan is busy, it waits as long as Groq asks and tries again
// by itself (up to 3 times), with a countdown and a Stop button.
const AI_RETRIES = 3;
function AiDescription({ section, description, ready, onGenerate, onUse }) {
  const [ai, setAi] = useState({ status: "idle" });
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const busy = ai.status === "busy" || ai.status === "waiting";
  const noteId = section.id + "-ai-note";
  async function generate(attempt = 0) {
    clearTimeout(timer.current);
    setAi((a) => ({ ...a, status: "busy", error: "", wait: 0 }));
    try {
      const result = await onGenerate();
      setAi({ status: "ready", text: result.description, model: result.model });
    } catch (e) {
      if (e?.status === 429 && !e.daily && attempt < AI_RETRIES) {
        let left = Math.min(60, Math.max(5, Math.ceil(e.retryIn || 20) + 1));
        setAi((a) => ({ ...a, status: "waiting", wait: left }));
        const tick = () => {
          left -= 1;
          if (left <= 0) return generate(attempt + 1);
          setAi((a) => (a.status === "waiting" ? { ...a, wait: left } : a));
          timer.current = setTimeout(tick, 1000);
        };
        timer.current = setTimeout(tick, 1000);
        return;
      }
      setAi((a) => ({
        ...a,
        status: "ready",
        error:
          e?.status === 429 && !e.daily
            ? "The AI is still busy. Please try again in a minute."
            : e?.message ||
              "The AI could not write a description right now. Please try again.",
      }));
    }
  }
  function stopWaiting() {
    clearTimeout(timer.current);
    setAi((a) => ({ ...a, status: a.text ? "ready" : "idle", wait: 0 }));
  }
  return (
    <>
      <div className="rb-ai-row">
        <button
          type="button"
          className="rb-ai-button"
          disabled={!ready || busy}
          aria-describedby={noteId}
          onClick={() => generate()}
        >
          {busy ? (
            <Loader2 size={15} className="rb-spin" aria-hidden="true" />
          ) : (
            <WandSparkles size={15} aria-hidden="true" />
          )}{" "}
          {ai.status === "waiting"
            ? `Trying again in ${ai.wait} s…`
            : busy
              ? "Writing…"
              : ai.text
                ? "Write another"
                : "Generate AI description"}
        </button>
        <small id={noteId}>
          {ready
            ? "Drafts a description from this section's rating, answers, comments, your notes and up to 3 photos. You review it before it's added."
            : "Add photos, comments or checklist answers first, so the AI has something to describe."}
        </small>
      </div>
      <div aria-live="polite">
        {ai.status === "waiting" && (
          <p className="rb-ai-wait">
            The free AI plan allows only a few requests a minute, so this waits
            and tries again by itself.{" "}
            <button type="button" onClick={stopWaiting}>
              Stop
            </button>
          </p>
        )}
        {ai.error && (
          <p className="rb-ai-error" role="alert">
            <CircleAlert size={14} aria-hidden="true" /> {ai.error}
          </p>
        )}
        {ai.text && (
          <div
            className="rb-ai-draft"
            role="group"
            aria-label="AI draft description"
          >
            <span className="rb-ai-draft-label">
              <WandSparkles size={13} aria-hidden="true" />{" "}
              {ai.model === "preview"
                ? "Preview sample (no AI was called)"
                : "AI draft · check it before using"}
            </span>
            <p>{ai.text}</p>
            <div className="rb-ai-actions">
              <button
                type="button"
                className="rb-primary"
                disabled={busy}
                onClick={() => {
                  onUse(ai.text);
                  setAi({ status: "idle" });
                }}
              >
                {description.trim()
                  ? "Replace my description"
                  : "Use this description"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setAi({ status: "idle" })}
              >
                Discard
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default function SectionCard({
  section,
  value,
  fresh = false,
  state,
  issues,
  showIssues,
  optionsFor,
  commentChoices = [],
  onAddOption,
  onOwnComment = () => {},
  onChange,
  onRemove,
  media,
  aiReady = false,
  onAiDescription,
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const notInspected = value.rating === "not_inspected";
  const finding = ["marginal", "defective"].includes(value.rating);
  const descId = section.id + "-description";
  return (
    <article
      id={"section-" + section.id}
      className={
        "rb-section is-" +
        state +
        (value.rating ? " rated-" + value.rating : "") +
        (fresh ? " is-fresh" : "")
      }
      aria-labelledby={section.id + "-title"}
    >
      <header>
        <span className="rb-section-icon">
          <ReportIcon name={section.icon} />
        </span>
        <div className="rb-section-title">
          <h3 id={section.id + "-title"}>
            {section.title}
            {state === "complete" && (
              <CheckCircle2
                size={16}
                className="rb-done-icon"
                aria-label="Complete"
              />
            )}
          </h3>
          {section.subtitle && <small>{section.subtitle}</small>}
          {(value.captured || value.skipped) && (
            <span
              className={"rb-site-tag" + (value.skipped ? " is-skipped" : "")}
            >
              {value.skipped ? (
                <>
                  <SkipForward size={12} aria-hidden="true" /> Skipped on site ·{" "}
                  {value.skipped}
                </>
              ) : (
                <>
                  <Camera size={12} aria-hidden="true" /> Captured on site ·{" "}
                  {new Date(value.captured).toLocaleTimeString("en-CA", {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </>
              )}
              {fresh && <strong> · New</strong>}
            </span>
          )}
        </div>
        <RatingChips
          label={"Rating for " + section.title}
          value={value.rating}
          onChange={(rating) => onChange({ rating })}
        />
        <button
          type="button"
          className="rb-icon-button"
          aria-label={"Remove " + section.title + " from the report"}
          onClick={() => setConfirmRemove(true)}
        >
          <Trash2 size={16} />
        </button>
      </header>
      {confirmRemove && (
        <div
          className="rb-confirm rb-confirm-bar"
          role="group"
          aria-label="Confirm remove section"
        >
          <span>
            Remove this section from the report? Its answers and photos are
            removed too.
          </span>
          <button type="button" onClick={() => setConfirmRemove(false)}>
            Keep section
          </button>
          <button type="button" className="rb-danger" onClick={onRemove}>
            Remove
          </button>
        </div>
      )}
      <div className="rb-section-body">
        <div className="rb-section-main">
          {notInspected ? (
            <div className="rb-fields">
              <label className="rb-field" htmlFor={section.id + "-reason"}>
                <span>
                  Why was it not inspected?<em aria-hidden="true">*</em>
                </span>
                <select
                  id={section.id + "-reason"}
                  value={value.reason || ""}
                  className={value.reason ? "" : "is-empty"}
                  onChange={(e) => onChange({ reason: e.target.value })}
                >
                  <option value="" disabled>
                    Select a reason
                  </option>
                  {NOT_INSPECTED_REASONS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            section.fields.length > 0 && (
              <div className="rb-fields">
                {section.fields.map((f) => (
                  <Field
                    key={f.key}
                    section={section}
                    field={f}
                    value={value.fields?.[f.key]}
                    options={optionsFor(f)}
                    onAddOption={(option) => onAddOption(f, option)}
                    onValue={(v) =>
                      onChange({ fields: { ...value.fields, [f.key]: v } })
                    }
                  />
                ))}
              </div>
            )
          )}
          <Comments
            section={section}
            value={value}
            choices={commentChoices}
            onChange={onChange}
            onOwnComment={onOwnComment}
          />
          <div className="rb-field">
            <label htmlFor={descId}>
              {notInspected ? "Note (optional)" : "Add description"}
              {finding && <em aria-hidden="true">*</em>}
            </label>
            <textarea
              id={descId}
              rows={4}
              maxLength={4000}
              value={value.description}
              placeholder={
                notInspected
                  ? "e.g. Attic hatch sealed shut; inspect once access is provided."
                  : "Describe what you saw, where it is and why it matters."
              }
              onChange={(e) => onChange({ description: e.target.value })}
            />
            <AiDescription
              section={section}
              description={value.description || ""}
              ready={aiReady && Boolean(onAiDescription)}
              onGenerate={onAiDescription}
              onUse={(description) => onChange({ description })}
            />
          </div>
          {finding && (
            <div className="rb-recommend">
              <label
                className="rb-field"
                htmlFor={section.id + "-recommendation"}
              >
                <span>Recommendation (optional)</span>
                <textarea
                  id={section.id + "-recommendation"}
                  rows={2}
                  maxLength={1000}
                  value={value.recommendation}
                  placeholder="e.g. Have a licensed electrician replace the damaged receptacle."
                  onChange={(e) => onChange({ recommendation: e.target.value })}
                />
              </label>
              <div
                className="rb-field"
                role="group"
                aria-labelledby={section.id + "-urgency"}
              >
                <span id={section.id + "-urgency"}>Urgency</span>
                <div className="rb-segmented is-light">
                  {URGENCY.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      aria-pressed={value.urgency === u.id}
                      className={value.urgency === u.id ? "is-active" : ""}
                      onClick={() =>
                        onChange({
                          urgency: value.urgency === u.id ? "" : u.id,
                        })
                      }
                    >
                      {u.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {showIssues && issues.length > 0 && (
            <p className="rb-issues" role="status">
              <CircleAlert size={15} aria-hidden="true" /> {issues.join(" · ")}
            </p>
          )}
        </div>
        <MediaPanel
          section={section}
          required={value.rating === "defective"}
          {...media}
        />
      </div>
    </article>
  );
}

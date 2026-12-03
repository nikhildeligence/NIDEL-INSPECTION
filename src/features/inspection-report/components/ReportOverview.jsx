import React, { useState } from "react";
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  CircleX,
  TriangleAlert,
} from "lucide-react";
import ReportIcon from "./ReportIcon.jsx";
import {
  ratingLabel,
  sectionIssues,
  sectionState,
  valueOf,
} from "../model/report-model.js";
import { URGENCY } from "../model/report-templates.js";

const RATING_ICON = {
  pass: CircleCheck,
  marginal: TriangleAlert,
  defective: CircleX,
  not_inspected: CircleMinus,
};

// Overview tab: what's complete, what's missing and the main findings.
export default function ReportOverview({ draft, progress, stats, onOpen }) {
  const [open, setOpen] = useState(
    () => new Set(progress.missing.map((m) => m.category.id)),
  );
  const toggle = (id) => {
    const next = new Set(open);
    next.has(id) ? next.delete(id) : next.add(id);
    setOpen(next);
  };
  return (
    <div className="rb-overview">
      <div className="rb-overview-main">
        {stats.findings.length > 0 && (
          <section className="rb-card" aria-labelledby="findings-title">
            <h3 id="findings-title">Key findings</h3>
            <ul className="rb-findings">
              {stats.findings.map(({ category, section, value }) => (
                <li key={section.id} className={"is-" + value.rating}>
                  <span className={"rb-pill is-" + value.rating}>
                    {ratingLabel(value.rating)}
                  </span>
                  <button
                    type="button"
                    className="rb-link"
                    onClick={() => onOpen(category.id, section.id)}
                  >
                    {category.title} › {section.title}
                  </button>
                  {value.urgency && (
                    <small>
                      {URGENCY.find((u) => u.id === value.urgency)?.label}
                    </small>
                  )}
                  {value.description && <p>{value.description}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="rb-card" aria-label="Sections by category">
          {draft.categories.map((c) => {
            const done = c.sections.filter(
              (s) => !sectionIssues(s, valueOf(draft, s.id)).length,
            ).length;
            const expanded = open.has(c.id);
            return (
              <div key={c.id} className="rb-accordion">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => toggle(c.id)}
                >
                  <span className="rb-section-icon is-small">
                    <ReportIcon name={c.icon} size={16} />
                  </span>
                  <strong>{c.title}</strong>
                  <small
                    className={done === c.sections.length ? "is-done" : ""}
                  >
                    {done} of {c.sections.length} complete
                  </small>
                  <ChevronDown size={18} className="rb-chevron" />
                </button>
                {expanded && (
                  <ul>
                    {c.sections.length === 0 && (
                      <li className="rb-muted">No sections yet.</li>
                    )}
                    {c.sections.map((s) => {
                      const value = valueOf(draft, s.id);
                      const issues = sectionIssues(s, value);
                      const Icon = RATING_ICON[value.rating] || CircleAlert;
                      return (
                        <li key={s.id}>
                          <Icon
                            size={17}
                            className={
                              "rb-status-icon is-" + (value.rating || "none")
                            }
                            aria-hidden="true"
                          />
                          <span>
                            <strong>{s.title}</strong>
                            <small>
                              {issues.length
                                ? issues.join(" · ")
                                : ratingLabel(value.rating) +
                                  (value.media?.length
                                    ? ` · ${value.media.length} file${value.media.length > 1 ? "s" : ""}`
                                    : "")}
                            </small>
                          </span>
                          <button
                            type="button"
                            className="rb-small"
                            onClick={() => onOpen(c.id, s.id)}
                          >
                            {sectionState(s, value) === "complete"
                              ? "View"
                              : "Open"}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      </div>
      <aside className="rb-overview-side">
        <section className="rb-card">
          <small>Report completion</small>
          <p className="rb-big-number">
            {progress.percent}% <span>complete</span>
          </p>
          <div
            className="rb-bar"
            role="progressbar"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Report completion"
          >
            <span style={{ width: progress.percent + "%" }} />
          </div>
          <small>
            {progress.done} of {progress.total} sections complete
          </small>
        </section>
        <section className="rb-card">
          <h3>Inspection summary</h3>
          <dl className="rb-summary">
            <div>
              <dt>Sections</dt>
              <dd>{stats.sections}</dd>
            </div>
            <div className="is-defective">
              <dt>
                <CircleX size={15} aria-hidden="true" /> Defective
              </dt>
              <dd>{stats.defective}</dd>
            </div>
            <div className="is-marginal">
              <dt>
                <TriangleAlert size={15} aria-hidden="true" /> Marginal
              </dt>
              <dd>{stats.marginal}</dd>
            </div>
            <div className="is-pass">
              <dt>
                <CircleCheck size={15} aria-hidden="true" /> Passed
              </dt>
              <dd>{stats.passed}</dd>
            </div>
            <div>
              <dt>
                <CircleMinus size={15} aria-hidden="true" /> Not inspected
              </dt>
              <dd>{stats.notInspected}</dd>
            </div>
            <div>
              <dt>Photos · videos</dt>
              <dd>
                {stats.photos} · {stats.videos}
              </dd>
            </div>
          </dl>
        </section>
      </aside>
    </div>
  );
}

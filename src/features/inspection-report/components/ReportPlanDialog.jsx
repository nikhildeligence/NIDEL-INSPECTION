/*
PLAN POPUP: opens from "Generate report". The inspector chooses what to inspect
and drags categories and sections into the order they'll walk the property.
Start saves the plan, then asks how to begin: follow that order with the camera,
pick each section as they go, or fill everything in on the computer.
Works on phones, tablets and computers (mouse, touch and keyboard).
*/
import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  ChevronDown,
  GripVertical,
  ListChecks,
  Monitor,
  Plus,
  Shuffle,
  Trash2,
} from "lucide-react";
import SortableList, { arrayMove } from "./SortableList.jsx";
import "../styles/reports.css";
import "../styles/capture.css";
import ReportIcon from "./ReportIcon.jsx";
import { Modal } from "./ReportDialogs.jsx";
import {
  captureSequence,
  captureStatus,
  composeDraft,
  createDraft,
  newCategory,
  newSection,
  orderOf,
  planScope,
} from "../model/report-model.js";
import { reportError } from "../services/report-service.js";
import { quietly } from "../../../lib/logger.js";

function MoveButtons({ index, count, label, onMove }) {
  return (
    <span className="rb-move">
      <button
        type="button"
        className="rb-icon-button"
        disabled={index === 0}
        aria-label={"Move " + label + " up"}
        onClick={() => onMove(index, index - 1)}
      >
        <ArrowUp size={15} />
      </button>
      <button
        type="button"
        className="rb-icon-button"
        disabled={index === count - 1}
        aria-label={"Move " + label + " down"}
        onClick={() => onMove(index, index + 1)}
      >
        <ArrowDown size={15} />
      </button>
    </span>
  );
}

function SectionList({ category, counts, onChange }) {
  const [name, setName] = useState("");
  const move = (from, to) =>
    onChange({ ...category, sections: arrayMove(category.sections, from, to) });
  return (
    <>
      <SortableList
        items={category.sections}
        getId={(s) => s.id}
        onMove={move}
        label="section"
        className="rb-plan-sections"
        itemClassName={(s) => "rb-plan-section" + (s.selected ? "" : " is-off")}
        renderItem={(s, i, handle) => (
          <>
            {handle}
            <label>
              <input
                type="checkbox"
                checked={s.selected}
                onChange={(e) =>
                  onChange({
                    ...category,
                    sections: category.sections.map((x) =>
                      x.id === s.id ? { ...x, selected: e.target.checked } : x,
                    ),
                  })
                }
              />
              <span>
                <strong>
                  {s.title}
                  {s.custom && <em className="rb-tag">Your section</em>}
                  {counts[s.id] > 0 && (
                    <em className="rb-tag is-info">
                      {counts[s.id]} photo{counts[s.id] > 1 ? "s" : ""}
                    </em>
                  )}
                </strong>
                {s.subtitle && <small>{s.subtitle}</small>}
              </span>
            </label>
            <MoveButtons
              index={i}
              count={category.sections.length}
              label={s.title}
              onMove={move}
            />
            {s.custom && !counts[s.id] && (
              <button
                type="button"
                className="rb-icon-button"
                aria-label={"Remove " + s.title}
                onClick={() =>
                  onChange({
                    ...category,
                    sections: category.sections.filter((x) => x.id !== s.id),
                  })
                }
              >
                <Trash2 size={15} />
              </button>
            )}
          </>
        )}
      />
      <form
        className="rb-inline-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length < 2) return;
          onChange({
            ...category,
            sections: [
              ...category.sections,
              { ...newSection(name), selected: true },
            ],
          });
          setName("");
        }}
      >
        <input
          aria-label={"New section in " + category.title}
          placeholder="Add your own section…"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={name.trim().length < 2}>
          <Plus size={15} /> Add
        </button>
      </form>
    </>
  );
}

export default function ReportPlanDialog({
  request,
  user,
  reportApi,
  editing = false,
  onClose,
  onStart,
  onSaved,
}) {
  const [stage, setStage] = useState("loading"),
    [plan, setPlan] = useState(null),
    [saved, setSaved] = useState(null),
    [version, setVersion] = useState(0),
    [library, setLibrary] = useState({}),
    [counts, setCounts] = useState({}),
    [sectionValues, setSectionValues] = useState({}),
    [open, setOpen] = useState(() => new Set()),
    [makeDefault, setMakeDefault] = useState(false),
    [categoryName, setCategoryName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    Promise.all([
      reportApi.load(request.id),
      reportApi.library(user.id).catch(() => ({})),
    ])
      .then(([data, lib]) => {
        if (!live) return;
        const existing = data.draft?.data?.categories ? data.draft.data : null;
        setSaved(existing);
        setVersion(data.draft?.version || 0);
        setLibrary(lib || {});
        const tally = {};
        for (const m of data.media)
          tally[m.section_id] = (tally[m.section_id] || 0) + 1;
        setCounts(tally);
        setSectionValues(
          Object.fromEntries(data.sections.map((s) => [s.section_id, s.value])),
        );
        const next = planScope(request, lib || {}, existing);
        setPlan(next);
        setOpen(new Set(next.categories.slice(0, 1).map((c) => c.id)));
        setStage("plan");
      })
      .catch((e) => {
        if (live) {
          setError(reportError(e));
          setStage("plan");
        }
      });
    return () => {
      live = false;
    };
  }, [request, user.id, reportApi]);

  const selected = plan
    ? plan.categories.reduce(
        (n, c) => n + c.sections.filter((s) => s.selected).length,
        0,
      )
    : 0;
  const moveCategory = (from, to) =>
    setPlan({ ...plan, categories: arrayMove(plan.categories, from, to) });
  const setCategory = (category) =>
    setPlan({
      ...plan,
      categories: plan.categories.map((c) =>
        c.id === category.id ? category : c,
      ),
    });

  // After saving: the order the camera will follow and how much is already done.
  const preview = useMemo(() => {
    if (!saved) return null;
    const draft = composeDraft(saved, sectionValues);
    const sequence = captureSequence(draft);
    const done = sequence.filter(
      ({ section }) => captureStatus(draft.values[section.id]) !== "todo",
    ).length;
    const next = sequence.find(
      ({ section }) => captureStatus(draft.values[section.id]) === "todo",
    );
    return { total: sequence.length, done, next };
  }, [saved, sectionValues]);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const structure = createDraft(plan, saved || {});
      const row = await reportApi.saveDraft(request.id, version, structure);
      setVersion(row.version);
      setSaved(structure);
      if (makeDefault) {
        const ordered = {
          ...plan,
          categories: plan.categories.map((c) => ({
            ...c,
            sections: c.sections.filter((s) => !s.custom),
          })),
        };
        await reportApi
          .saveLibrary({
            ...library,
            order: { ...library.order, [plan.template]: orderOf(ordered) },
          })
          .catch(quietly("saving your default order"));
      }
      if (editing) onSaved?.(row);
      else setStage("mode");
    } catch (e) {
      setError(reportError(e));
    } finally {
      setBusy(false);
    }
  }

  if (stage === "mode")
    return (
      <Modal title="How do you want to start?" onClose={onClose} wide>
        <div className="rb-mode">
          <button
            type="button"
            className="rb-mode-card is-primary"
            disabled={!preview?.next}
            onClick={() => onStart("order")}
          >
            <span className="rb-mode-icon">
              <ListChecks size={26} />
            </span>
            <strong>
              {preview?.done ? "Continue in my order" : "Follow my order"}
            </strong>
            <span>
              {preview?.next
                ? `The camera opens for each section in your order, starting with ${preview.next.category.title} › ${preview.next.section.title}.`
                : "Every section is already done."}
            </span>
            {preview?.done > 0 && (
              <small>
                {preview.done} of {preview.total} sections done
              </small>
            )}
          </button>
          <button
            type="button"
            className="rb-mode-card"
            onClick={() => onStart("custom")}
          >
            <span className="rb-mode-icon">
              <Shuffle size={26} />
            </span>
            <strong>Custom</strong>
            <span>
              Choose which section to photograph next, one at a time, in any
              order.
            </span>
          </button>
        </div>
        <div className="rb-mode-footer">
          <button
            type="button"
            className="rb-back"
            onClick={() => setStage("plan")}
          >
            <ArrowLeft size={15} /> Back to the plan
          </button>
          <button
            type="button"
            className="rb-link"
            onClick={() => onStart("desk")}
          >
            <Monitor size={15} /> Fill in on this computer instead
          </button>
        </div>
      </Modal>
    );

  return (
    <Modal
      title={editing ? "Change the order" : "Plan your inspection"}
      onClose={onClose}
      busy={busy}
      wide
      footer={
        plan && (
          <>
            <label className="rb-default-order">
              <input
                type="checkbox"
                checked={makeDefault}
                onChange={(e) => setMakeDefault(e.target.checked)}
              />
              Save this order as my default
            </label>
            <span className="rb-plan-count">
              <strong>{selected}</strong> section{selected === 1 ? "" : "s"}
            </span>
            <button type="button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className="rb-primary"
              disabled={!selected || busy}
              onClick={save}
            >
              {busy ? (
                "Saving…"
              ) : editing ? (
                "Save order"
              ) : (
                <>
                  <Camera size={16} /> Start
                </>
              )}
            </button>
          </>
        )
      }
    >
      {stage === "loading" ? (
        <p role="status">Loading the checklist…</p>
      ) : !plan ? (
        <p className="rb-error" role="alert">
          {error}
        </p>
      ) : (
        <div className="rb-plan">
          <p className="rb-plan-intro">
            Drag <GripVertical size={14} aria-label="the handle" /> to set the
            order you'll walk the property. Open a category to order its
            sections. Untick anything you won't inspect, or add your own.
          </p>
          <ul className="rb-booked-inline" aria-label="Client booked">
            {(plan.services.length ? plan.services : ["Full inspection"]).map(
              (s) => (
                <li key={s}>{s}</li>
              ),
            )}
          </ul>
          <SortableList
            items={plan.categories}
            getId={(c) => c.id}
            onMove={moveCategory}
            label="category"
            className="rb-plan-categories"
            itemClassName={(c) =>
              "rb-plan-category" +
              (c.sections.some((s) => s.selected) ? "" : " is-off")
            }
            renderItem={(c, i, handle) => {
              const on = c.sections.filter((s) => s.selected).length;
              const expanded = open.has(c.id);
              return (
                <>
                  <div className="rb-plan-row">
                    {handle}
                    <span className="rb-plan-number">{i + 1}</span>
                    <span className="rb-section-icon is-small">
                      <ReportIcon name={c.icon} size={16} />
                    </span>
                    <button
                      type="button"
                      className="rb-plan-toggle"
                      aria-expanded={expanded}
                      onClick={() => {
                        const next = new Set(open);
                        next.has(c.id) ? next.delete(c.id) : next.add(c.id);
                        setOpen(next);
                      }}
                    >
                      <strong>{c.title}</strong>
                      <small>
                        {on} of {c.sections.length} ·{" "}
                        {c.sections
                          .filter((s) => s.selected)
                          .map((s) => s.title)
                          .join(", ") || "none selected"}
                      </small>
                      <ChevronDown size={18} className="rb-chevron" />
                    </button>
                    <input
                      type="checkbox"
                      aria-label={"Include all of " + c.title}
                      checked={
                        c.sections.length > 0 && on === c.sections.length
                      }
                      ref={(el) => {
                        if (el)
                          el.indeterminate = on > 0 && on < c.sections.length;
                      }}
                      onChange={(e) =>
                        setCategory({
                          ...c,
                          sections: c.sections.map((s) => ({
                            ...s,
                            selected: e.target.checked,
                          })),
                        })
                      }
                    />
                    <MoveButtons
                      index={i}
                      count={plan.categories.length}
                      label={c.title}
                      onMove={moveCategory}
                    />
                  </div>
                  {expanded && (
                    <SectionList
                      category={c}
                      counts={counts}
                      onChange={setCategory}
                    />
                  )}
                </>
              );
            }}
          />
          <form
            className="rb-inline-add rb-plan-new"
            onSubmit={(e) => {
              e.preventDefault();
              if (categoryName.trim().length < 2) return;
              const c = newCategory(categoryName);
              setPlan({ ...plan, categories: [...plan.categories, c] });
              setOpen(new Set(open).add(c.id));
              setCategoryName("");
            }}
          >
            <input
              aria-label="New category name"
              placeholder="Add a category, e.g. Outbuildings"
              maxLength={60}
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
            />
            <button type="submit" disabled={categoryName.trim().length < 2}>
              <Plus size={15} /> Add category
            </button>
          </form>
          {plan.existing && (
            <p className="rb-muted">
              Unticked sections keep any photos and comments already taken. Tick
              them again to bring them back.
            </p>
          )}
          {error && (
            <p className="rb-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

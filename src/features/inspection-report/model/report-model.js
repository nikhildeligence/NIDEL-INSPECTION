/*
REPORT RULES: what to inspect and in which order, what is still missing, and
the findings summary. No screen or database code, so each rule can be tested.
The saved plan looks like:
  { schema: 2, template, categories: [{ id, title, icon, sections: [section] }],
    customOptions: { ["sectionId.fieldKey"]: [option] }, submittedAt }
Screens combine it with one value per section (saved separately) into a draft:
  draft.values[sectionId] = { rating, reason, fields, description, comments,
    recommendation, urgency, captured, skipped, media: [photo] }
*/
import { selectedServices } from "../../bookings/model/booking-model.js";
import {
  FULL_SERVICES,
  GENERIC_COMMENTS,
  RATINGS,
  RESIDENTIAL_TYPES,
  SERVICE_SYSTEMS,
  SPECIALIST_SERVICES,
  TEMPLATES,
  specialistSection,
} from "./report-templates.js";
import { uuid } from "../../../lib/uuid.js";

export const templateKey = (propertyType) =>
  RESIDENTIAL_TYPES.includes(propertyType) ? "residential" : "commercial";

const KNOWN = [
  ...FULL_SERVICES,
  ...SPECIALIST_SERVICES,
  ...Object.keys(SERVICE_SYSTEMS),
];

// Put categories and sections in a saved order; anything not in it keeps its place after.
export function applyOrder(categories, order) {
  if (!order?.categories) return categories;
  const rank = (list, id) => {
    const i = list.indexOf(id);
    return i < 0 ? 1e6 : i;
  };
  return [...categories]
    .map((c, i) => ({ c, i }))
    .sort(
      (a, b) =>
        rank(order.categories, a.c.id) - rank(order.categories, b.c.id) ||
        a.i - b.i,
    )
    .map(({ c }) => {
      const sections = order.sections?.[c.id];
      if (!sections) return c;
      return {
        ...c,
        sections: c.sections
          .map((s, i) => ({ s, i }))
          .sort(
            (a, b) =>
              rank(sections, a.s.id) - rank(sections, b.s.id) || a.i - b.i,
          )
          .map(({ s }) => s),
      };
    });
}

export const orderOf = (plan) => ({
  categories: plan.categories.map((c) => c.id),
  sections: Object.fromEntries(
    plan.categories.map((c) => [c.id, c.sections.map((s) => s.id)]),
  ),
});

// Build the plan from what the client booked. Every template section is listed;
// the ones that match the booking start ticked. The inspector's saved default
// order is applied. If a plan already exists, it is shown as saved, with the
// other checklist sections available but unticked.
export function planScope(request, library = {}, existing = null) {
  const fresh = bookedScope(request);
  if (!existing?.categories) {
    fresh.categories = applyOrder(
      fresh.categories,
      library.order?.[fresh.template],
    );
    return fresh;
  }
  const used = new Set(
    existing.categories.flatMap((c) => c.sections.map((s) => s.id)),
  );
  const extras = Object.fromEntries(
    fresh.categories.map((c) => [
      c.id,
      c.sections.filter((s) => !used.has(s.id)),
    ]),
  );
  const categories = existing.categories.map((c) => ({
    ...structuredClone(c),
    sections: [
      ...c.sections.map((s) => ({
        ...structuredClone(s),
        selected: true,
        recommended: false,
      })),
      ...(extras[c.id] || []).map((s) => ({ ...s, selected: false })),
    ],
  }));
  const seen = new Set(categories.map((c) => c.id));
  for (const c of fresh.categories)
    if (!seen.has(c.id))
      categories.push({
        ...c,
        sections: c.sections.map((s) => ({ ...s, selected: false })),
      });
  return {
    ...fresh,
    template: existing.template || fresh.template,
    categories,
    existing: true,
  };
}

function bookedScope(request) {
  const details = request?.details || {};
  const template = templateKey(details.propertyType);
  const services = selectedServices(details);
  const full =
    !services.length ||
    services.some((s) => FULL_SERVICES.includes(s) || !KNOWN.includes(s));
  const systems = new Set(services.flatMap((s) => SERVICE_SYSTEMS[s] || []));
  const categories = TEMPLATES[template].categories.map((c) => ({
    id: c.id,
    title: c.title,
    icon: c.icon,
    sections: c.sections.map((s) => ({
      ...structuredClone(s),
      selected: full || systems.has(s.system),
      recommended: full || systems.has(s.system),
    })),
  }));
  const specialists = services.filter((s) => SPECIALIST_SERVICES.includes(s));
  if (specialists.length)
    categories.push({
      id: "specialist",
      title: "Specialist services",
      icon: "Microscope",
      sections: specialists.map((s) => ({
        ...specialistSection(s),
        selected: true,
        recommended: true,
      })),
    });
  return { template, services, full, categories };
}

const id = (prefix) => prefix + "-" + uuid();

export function newCategory(title) {
  return {
    id: id("cat"),
    title: title.trim(),
    icon: "ClipboardList",
    custom: true,
    sections: [],
  };
}

export function newSection(title, subtitle = "") {
  return {
    id: id("custom"),
    title: title.trim(),
    subtitle: subtitle.trim(),
    icon: "ClipboardList",
    system: "custom",
    custom: true,
    fields: [],
    comments: GENERIC_COMMENTS,
  };
}

// Turn the confirmed plan into the saved plan. Only ticked sections are kept.
export function createDraft(plan, previous = {}) {
  return {
    ...previous,
    schema: 2,
    template: plan.template,
    categories: plan.categories
      .map((c) => ({
        id: c.id,
        title: c.title,
        icon: c.icon,
        ...(c.custom ? { custom: true } : {}),
        sections: c.sections
          .filter((s) => s.selected)
          .map(({ selected, recommended, ...s }) => structuredClone(s)),
      }))
      .filter((c) => c.sections.length || c.custom),
    customOptions: previous.customOptions || {},
  };
}

// Combine the saved plan with each section's saved value and its photos.
export function composeDraft(plan, sections = {}, media = []) {
  const values = {};
  for (const [id, value] of Object.entries(sections))
    values[id] = { ...value, media: [] };
  for (const m of media) {
    values[m.sectionId] ||= { media: [] };
    values[m.sectionId].media.push(m);
  }
  return { ...plan, values };
}

// The camera flow walks through sections in plan order.
export const captureSequence = (draft) =>
  draft.categories.flatMap((category) =>
    category.sections.map((section) => ({ category, section })),
  );

export function captureStatus(value) {
  if (value?.skipped) return "skipped";
  if (value?.captured) return "done";
  return "todo";
}

export function nextToCapture(draft) {
  return (
    captureSequence(draft).find(
      ({ section }) => captureStatus(draft.values?.[section.id]) === "todo",
    ) || null
  );
}

// Saved comments for custom sections are shared across all custom sections.
export const commentKey = (section) => (section.custom ? "custom" : section.id);

// The latest quick comments for each checklist section, looked up by id. Reports
// keep a copy of their sections from when they were created, so a report started
// before comments were added (or before they changed) still gets current ones.
const TEMPLATE_COMMENTS = new Map();
for (const template of Object.values(TEMPLATES))
  for (const category of template.categories)
    for (const s of category.sections)
      if (!TEMPLATE_COMMENTS.has(s.id)) TEMPLATE_COMMENTS.set(s.id, s.comments);
for (const service of SPECIALIST_SERVICES) {
  const s = specialistSection(service);
  TEMPLATE_COMMENTS.set(s.id, s.comments);
}

export function suggestedComments(section) {
  return (
    TEMPLATE_COMMENTS.get(section.id) ||
    (section.comments?.length ? section.comments : GENERIC_COMMENTS)
  );
}

export function commentOptions(section, value = {}, library = {}) {
  return [
    ...new Set([
      ...suggestedComments(section),
      ...(section.comments || []),
      ...(library.comments?.[commentKey(section)] || []),
      ...(value.comments || []),
    ]),
  ];
}

export function addLibraryComment(library, section, comment) {
  const key = commentKey(section),
    text = comment.trim().slice(0, 120);
  const list = library.comments?.[key] || [];
  if (!text || list.some((c) => c.toLowerCase() === text.toLowerCase()))
    return library;
  return {
    ...library,
    comments: { ...library.comments, [key]: [...list, text] },
  };
}

// Template sections not yet in the draft, offered by "+ Add section".
export function availableSections(draft, categoryId) {
  const used = new Set(
    draft.categories.flatMap((c) => c.sections.map((s) => s.id)),
  );
  const category = TEMPLATES[draft.template]?.categories.find(
    (c) => c.id === categoryId,
  );
  return (category?.sections || []).filter((s) => !used.has(s.id));
}

// Template categories not yet in the draft, offered by "+ Add category".
export function availableCategories(draft) {
  const used = new Set(draft.categories.map((c) => c.id));
  return (TEMPLATES[draft.template]?.categories || []).filter(
    (c) => !used.has(c.id),
  );
}

export const emptyValue = () => ({
  rating: "",
  reason: "",
  fields: {},
  description: "",
  recommendation: "",
  urgency: "",
  media: [],
});

export const valueOf = (draft, sectionId) => ({
  ...emptyValue(),
  ...(draft.values?.[sectionId] || {}),
});

export function updateValue(draft, sectionId, patch) {
  return {
    ...draft,
    values: {
      ...draft.values,
      [sectionId]: { ...valueOf(draft, sectionId), ...patch },
    },
  };
}

export const optionKey = (section, field) => section.id + "." + field.key;

// Template options first, then the inspector's saved options, then this report's.
export function fieldOptions(section, field, draft, library = {}) {
  const key = optionKey(section, field);
  return [
    ...new Set([
      ...(field.options || []),
      ...(library.options?.[key] || []),
      ...(draft.customOptions?.[key] || []),
    ]),
  ];
}

export function addOption(draft, key, option) {
  const value = option.trim().slice(0, 80);
  if (!value) return draft;
  const list = draft.customOptions?.[key] || [];
  if (list.some((o) => o.toLowerCase() === value.toLowerCase())) return draft;
  return {
    ...draft,
    customOptions: { ...draft.customOptions, [key]: [...list, value] },
  };
}

const filled = (v) => v !== undefined && v !== null && String(v).trim() !== "";

// What still needs doing before a section counts as complete.
export function sectionIssues(section, value) {
  const issues = [];
  if (!value.rating) return ["Not rated yet"];
  if (value.rating === "not_inspected") {
    if (!filled(value.reason)) issues.push("Say why it was not inspected");
    return issues;
  }
  const missing = (section.fields || [])
    .filter((f) => f.required && !filled(value.fields?.[f.key]))
    .map((f) => f.label);
  if (missing.length) issues.push("Complete: " + missing.join(", "));
  if (
    ["marginal", "defective"].includes(value.rating) &&
    !filled(value.description)
  )
    issues.push("Describe the issue");
  if (value.rating === "defective" && !(value.media || []).length)
    issues.push("Add at least one photo of the defect");
  return issues;
}

export function sectionState(section, value) {
  const touched =
    value.rating ||
    filled(value.description) ||
    Object.values(value.fields || {}).some(filled) ||
    (value.media || []).length;
  if (!touched) return "empty";
  return sectionIssues(section, value).length ? "incomplete" : "complete";
}

export function progress(draft) {
  const missing = [];
  let total = 0;
  for (const category of draft.categories)
    for (const section of category.sections) {
      total++;
      const issues = sectionIssues(section, valueOf(draft, section.id));
      if (issues.length) missing.push({ category, section, issues });
    }
  const done = total - missing.length;
  return {
    total,
    done,
    percent: total ? Math.round((done / total) * 100) : 0,
    missing,
  };
}

export const ratingLabel = (id) =>
  RATINGS.find((r) => r.id === id)?.label || "Not rated";

export function summary(draft) {
  const counts = { pass: 0, marginal: 0, defective: 0, not_inspected: 0 };
  const findings = [];
  let photos = 0,
    videos = 0;
  for (const category of draft.categories)
    for (const section of category.sections) {
      const value = valueOf(draft, section.id);
      if (counts[value.rating] !== undefined) counts[value.rating]++;
      for (const m of value.media || [])
        m.type?.startsWith("video/") ? videos++ : photos++;
      if (["defective", "marginal"].includes(value.rating))
        findings.push({ category, section, value });
    }
  findings.sort(
    (a, b) =>
      (a.value.rating === "defective" ? 0 : 1) -
      (b.value.rating === "defective" ? 0 : 1),
  );
  return {
    sections: draft.categories.reduce((n, c) => n + c.sections.length, 0),
    passed: counts.pass,
    marginal: counts.marginal,
    defective: counts.defective,
    notInspected: counts.not_inspected,
    photos,
    videos,
    findings,
  };
}

export function formatFieldValue(field, value) {
  if (!filled(value)) return "—";
  if (field.type === "yesno") return value === "yes" ? "Yes" : "No";
  if (field.type === "rating") return ratingLabel(value);
  if (field.type === "number" && field.unit) return value + " " + field.unit;
  return String(value);
}

// "Generate AI description": what is sent to the n8n workflow for one section
// (see n8n/README.md). Photos are added by the service as short-lived links.
export const AI_PHOTO_LIMIT = 3;
export function aiRequest(
  section,
  value,
  { category = "", propertyType = "" } = {},
) {
  const fields = {};
  if (value.rating === "not_inspected") {
    if (filled(value.reason)) fields["Reason not inspected"] = value.reason;
  } else {
    for (const f of section.fields || [])
      if (filled(value.fields?.[f.key]))
        fields[f.label] = formatFieldValue(f, value.fields[f.key]);
  }
  return {
    sectionId: section.id,
    category,
    section: section.title,
    hint: section.subtitle || "",
    propertyType,
    rating: value.rating || "",
    fields,
    comments: value.comments || [],
    description: (value.description || "").trim(),
  };
}
// The first photos of the section (videos are skipped).
export const aiPhotoPaths = (value) =>
  (value.media || [])
    .filter((m) => m.path && !String(m.type || "").startsWith("video/"))
    .slice(0, AI_PHOTO_LIMIT)
    .map((m) => m.path);
// The AI needs something to describe.
export const canDescribe = (request, photoPaths = []) =>
  Object.keys(request.fields).length > 0 ||
  request.comments.length > 0 ||
  request.description !== "" ||
  photoPaths.length > 0;

export function elapsed(startedAt, now = Date.now()) {
  const start = Date.parse(startedAt || "");
  if (!Number.isFinite(start)) return "—";
  const s = Math.max(0, Math.floor((now - start) / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function reportFileName(request) {
  const place = (request?.details?.address || "property")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const number = String(request?.report_number || "").replace(
    /[^A-Za-z0-9-]/g,
    "",
  );
  return `NiDel-basic-inspection-report-${number ? number + "-" : ""}${place || "property"}.pdf`;
}

/*
PROFESSIONAL REPORT (written with AI, reviewed by the inspector).
- professionalRequest: every section of the report, as the n8n workflow expects it.
- refreshSummary: keeps the summary lists in step with the reviewed findings.
- changesSince: sections added, removed or re-rated after the AI wrote the report.
The ratings always come from the inspector; the AI only writes the wording.
*/
import { formatFieldValue, valueOf } from "./report-model.js";
import { isVideo } from "./report-media.js";

export const PRIORITIES = [
  { id: "safety", label: "Safety concern" },
  { id: "repair", label: "Repair needed" },
  { id: "maintenance", label: "Maintenance" },
  { id: "monitor", label: "Monitor" },
];
export const priorityLabel = (id) =>
  PRIORITIES.find((p) => p.id === id)?.label || "Maintenance";

// What the report page sends to the n8n workflow (see the professional report guide).
export function professionalRequest(draft) {
  return draft.categories.flatMap((category) =>
    category.sections.map((section) => {
      const value = valueOf(draft, section.id);
      const fields = {};
      if (value.rating !== "not_inspected")
        for (const f of section.fields || []) {
          const shown = formatFieldValue(f, value.fields?.[f.key]);
          if (shown !== "—") fields[f.label] = shown;
        }
      const photos = (value.media || []).filter((m) => !isVideo(m));
      return {
        id: section.id,
        category: category.title,
        title: section.title,
        hint: section.subtitle || "",
        rating: value.rating || "",
        reason: value.reason || "",
        fields,
        comments: value.comments || [],
        description: (value.description || "").trim(),
        recommendation: (value.recommendation || "").trim(),
        urgency: value.urgency || "",
        photoCount: photos.length,
        photoCaptions: photos.map((m) => m.caption).filter(Boolean),
      };
    }),
  );
}

// After the inspector edits findings, rebuild the summary lists and counts from them.
export function refreshSummary(pro) {
  const groups = { safety: [], repair: [], maintenance: [], monitor: [] };
  const specialists = new Map();
  const counts = { pass: 0, marginal: 0, defective: 0, notInspected: 0 };
  for (const s of pro.sections || []) {
    if (s.rating === "not_inspected") counts.notInspected++;
    else if (counts[s.rating] !== undefined) counts[s.rating]++;
    for (const f of s.findings || []) {
      const key = groups[f.priority] ? f.priority : "maintenance";
      groups[key].push({
        sectionId: s.id,
        category: s.category,
        section: s.title,
        observation: f.observation || "",
        recommendation: f.recommendation || "",
        specialist: (f.specialist || "").trim(),
      });
      const who = (f.specialist || "").trim();
      if (who && !specialists.has(who.toLowerCase()))
        specialists.set(who.toLowerCase(), who);
    }
  }
  return {
    ...pro,
    summary: {
      ...(pro.summary || {}),
      counts,
      safety: groups.safety,
      repairs: groups.repair,
      maintenance: groups.maintenance,
      monitor: groups.monitor,
      specialists: [...specialists.values()],
    },
  };
}

// What changed in the inspection after the AI wrote the professional report.
export function changesSince(pro, draft) {
  if (!pro?.sections || !draft) return { added: 0, removed: 0, rerated: 0 };
  const now = new Map(
    draft.categories.flatMap((c) =>
      c.sections.map((s) => [s.id, valueOf(draft, s.id).rating || ""]),
    ),
  );
  const then = new Map(pro.sections.map((s) => [s.id, s.rating]));
  let added = 0,
    removed = 0,
    rerated = 0;
  for (const [id, rating] of now)
    if (!then.has(id)) added++;
    else if (then.get(id) !== rating) rerated++;
  for (const id of then.keys()) if (!now.has(id)) removed++;
  return { added, removed, rerated };
}

export const emptyFinding = () => ({
  observation: "",
  implication: "",
  recommendation: "",
  priority: "maintenance",
  specialist: "",
});

export function professionalFileName(request) {
  const place = (request?.details?.address || "property")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const number = String(request?.report_number || "").replace(
    /[^A-Za-z0-9-]/g,
    "",
  );
  return `NiDel-professional-inspection-report-${number ? number + "-" : ""}${place || "property"}.pdf`;
}

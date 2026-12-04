import test from "node:test";
import assert from "node:assert/strict";
import {
  addOption,
  aiPhotoPaths,
  aiRequest,
  availableCategories,
  availableSections,
  canDescribe,
  createDraft,
  elapsed,
  fieldOptions,
  newCategory,
  newSection,
  planScope,
  progress,
  reportFileName,
  sectionIssues,
  summary,
  updateValue,
  valueOf,
} from "../../src/features/inspection-report/model/report-model.js";
import { TEMPLATES } from "../../src/features/inspection-report/model/report-templates.js";
import { validateMediaFile } from "../../src/features/inspection-report/model/report-media.js";

const request = (details) => ({ id: "r", details });
const ticked = (plan) =>
  plan.categories.flatMap((c) =>
    c.sections.filter((s) => s.selected).map((s) => s.id),
  );

test("a full home inspection ticks every residential section", () => {
  const plan = planScope(
    request({
      propertyType: "Detached home",
      services: ["Pre-purchase home inspection"],
    }),
  );
  assert.equal(plan.template, "residential");
  assert.equal(plan.full, true);
  const all = TEMPLATES.residential.categories.flatMap((c) => c.sections);
  assert.equal(ticked(plan).length, all.length);
});

test("a single-system booking ticks only that system; others stay available", () => {
  const plan = planScope(
    request({ propertyType: "Office", services: ["HVAC inspection"] }),
  );
  assert.equal(plan.template, "commercial");
  assert.ok(ticked(plan).every((id) => id.startsWith("hvac.")));
  assert.ok(ticked(plan).length > 0);
  assert.ok(plan.categories.find((c) => c.id === "electrical").sections.length);
});

test("specialist services get their own sections; unknown services fall back to full", () => {
  const plan = planScope(
    request({
      propertyType: "Detached home",
      services: ["Roof inspection", "Radon measurement"],
    }),
  );
  const ids = ticked(plan);
  assert.ok(ids.includes("specialist.radon-measurement"));
  assert.ok(ids.includes("roof.covering"));
  assert.ok(!ids.includes("plumbing.supply"));
  assert.equal(
    planScope(request({ propertyType: "Condominium", service: "Old service" }))
      .full,
    true,
  );
  assert.equal(planScope(request({})).full, true);
});

test("draft keeps only ticked sections plus custom categories and sections", () => {
  const plan = planScope(
    request({
      propertyType: "Detached home",
      services: ["Plumbing inspection"],
    }),
  );
  const extra = newCategory("  Pool  ");
  extra.sections.push({
    ...newSection("Pool pump", "Pump and filter"),
    selected: true,
  });
  plan.categories.push(extra);
  const draft = createDraft(plan);
  assert.deepEqual(
    draft.categories.map((c) => c.title),
    ["Plumbing", "Pool"],
  );
  assert.equal(draft.categories[1].sections[0].custom, true);
  assert.equal("selected" in draft.categories[0].sections[0], false);
  assert.ok(availableSections(draft, "plumbing").length === 0);
  assert.ok(availableCategories(draft).some((c) => c.id === "roof"));
});

test("section rules: rating, required fields, description and defect photo", () => {
  const section = TEMPLATES.residential.categories[0].sections[0];
  const v = (patch) => ({ ...valueOf({ values: {} }, section.id), ...patch });
  assert.equal(sectionIssues(section, v({}))[0], "Not rated yet");
  assert.match(
    sectionIssues(section, v({ rating: "pass" }))[0],
    /Overall condition/,
  );
  const fields = { overall: "Good", access: "Fully accessible", safety: "no" };
  assert.deepEqual(sectionIssues(section, v({ rating: "pass", fields })), []);
  assert.deepEqual(sectionIssues(section, v({ rating: "defective", fields })), [
    "Describe the issue",
    "Add at least one photo of the defect",
  ]);
  assert.deepEqual(
    sectionIssues(
      section,
      v({
        rating: "defective",
        fields,
        description: "Cracked step",
        media: [{ id: "m", type: "image/jpeg" }],
      }),
    ),
    [],
  );
  assert.deepEqual(sectionIssues(section, v({ rating: "not_inspected" })), [
    "Say why it was not inspected",
  ]);
  assert.deepEqual(
    sectionIssues(
      section,
      v({ rating: "not_inspected", reason: "Not accessible" }),
    ),
    [],
  );
});

test("progress and summary count sections, findings and media", () => {
  const plan = planScope(
    request({
      propertyType: "Detached home",
      services: ["Plumbing inspection"],
    }),
  );
  let draft = createDraft(plan);
  const [supply, drains] = draft.categories[0].sections;
  assert.equal(progress(draft).percent, 0);
  draft = updateValue(draft, supply.id, {
    rating: "defective",
    fields: { material: "Copper", shutoff: "Leaking", leaks: "yes" },
    description: "Valve drips",
    media: [
      { id: "1", type: "image/jpeg" },
      { id: "2", type: "video/mp4" },
    ],
  });
  draft = updateValue(draft, drains.id, { rating: "pass" });
  const p = progress(draft);
  assert.equal(p.done, 1);
  assert.equal(p.percent, Math.round((1 / p.total) * 100));
  const s = summary(draft);
  assert.equal(s.defective, 1);
  assert.equal(s.passed, 1);
  assert.equal(s.photos, 1);
  assert.equal(s.videos, 1);
  assert.equal(s.findings[0].section.id, supply.id);
});

test("added options are trimmed, de-duplicated and shown after template options", () => {
  const plan = planScope(
    request({ propertyType: "Detached home", services: ["Roof inspection"] }),
  );
  let draft = createDraft(plan);
  const section = draft.categories[0].sections[0];
  const field = section.fields[0];
  const key = section.id + "." + field.key;
  draft = addOption(draft, key, "  Slate  ");
  draft = addOption(draft, key, "slate");
  draft = addOption(draft, key, "   ");
  const options = fieldOptions(section, field, draft, {
    options: { [key]: ["Cedar"] },
  });
  assert.deepEqual(options.slice(-2), ["Cedar", "Slate"]);
  assert.equal(options[0], field.options[0]);
});

test("elapsed time and report file name", () => {
  assert.equal(
    elapsed("2026-05-01T08:07:00Z", Date.parse("2026-05-01T09:30:15Z")),
    "01:23:15",
  );
  assert.equal(elapsed(null), "—");
  assert.equal(
    reportFileName({ details: { address: "2150 West End Ave." } }),
    "NiDel-basic-inspection-report-2150-west-end-ave.pdf",
  );
  assert.equal(
    reportFileName({
      report_number: "NDI-2026-00042",
      details: { address: "2150 West End Ave." },
    }),
    "NiDel-basic-inspection-report-NDI-2026-00042-2150-west-end-ave.pdf",
  );
});

test("media files must match their type and size limit", async () => {
  const jpeg = new File([new Uint8Array([255, 216, 255, 224, 0, 0])], "a.jpg", {
    type: "image/jpeg",
  });
  assert.equal(await validateMediaFile(jpeg), "jpg");
  const mp4 = new File(
    [new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109])],
    "clip.mp4",
    { type: "video/mp4" },
  );
  assert.equal(await validateMediaFile(mp4), "mp4");
  const fake = new File(["not an image"], "b.png", { type: "image/png" });
  await assert.rejects(() => validateMediaFile(fake), /does not match/);
  const gif = new File(["GIF89a"], "c.gif", { type: "image/gif" });
  await assert.rejects(() => validateMediaFile(gif), /JPG, PNG, WebP or MP4/);
});

test("saved default order is applied; an existing plan keeps its order and offers the rest unticked", async () => {
  const { applyOrder, orderOf, planScope, createDraft } =
    await import("../../src/features/inspection-report/model/report-model.js");
  const req = request({
    propertyType: "Detached home",
    services: ["Pre-purchase home inspection"],
  });
  const plan = planScope(req);
  const order = orderOf(plan);
  order.categories = [
    "plumbing",
    "roof",
    ...order.categories.filter((c) => !["plumbing", "roof"].includes(c)),
  ];
  order.sections.plumbing = ["plumbing.heater", "plumbing.supply"];
  const ordered = planScope(req, { order: { residential: order } });
  assert.deepEqual(
    ordered.categories.slice(0, 2).map((c) => c.id),
    ["plumbing", "roof"],
  );
  assert.deepEqual(
    ordered.categories[0].sections.slice(0, 2).map((s) => s.id),
    ["plumbing.heater", "plumbing.supply"],
  );
  assert.equal(ordered.categories[0].sections.length, 4);
  assert.deepEqual(applyOrder(plan.categories, null), plan.categories);

  const saved = createDraft({
    ...plan,
    categories: [
      {
        ...plan.categories[0],
        sections: plan.categories[0].sections.slice(0, 2).reverse(),
      },
    ],
  });
  const again = planScope(req, {}, saved);
  assert.equal(again.existing, true);
  assert.deepEqual(
    again.categories[0].sections.filter((s) => s.selected).map((s) => s.id),
    saved.categories[0].sections.map((s) => s.id),
  );
  assert.ok(again.categories[0].sections.some((s) => !s.selected));
  assert.ok(
    again.categories.some(
      (c) => c.id === "plumbing" && c.sections.every((s) => !s.selected),
    ),
  );
});

test("capture order, status and comments", async () => {
  const m =
    await import("../../src/features/inspection-report/model/report-model.js");
  const draft = m.createDraft(
    m.planScope(
      request({
        propertyType: "Detached home",
        services: ["Plumbing inspection"],
      }),
    ),
  );
  const seq = m.captureSequence(draft);
  assert.equal(seq[0].section.id, "plumbing.supply");
  const composed = m.composeDraft(
    draft,
    {
      "plumbing.supply": {
        captured: "now",
        comments: ["Corrosion", "My note"],
      },
      "plumbing.drains": { skipped: "Not accessible" },
    },
    [{ id: "p1", sectionId: "plumbing.supply", path: "x", type: "image/jpeg" }],
  );
  assert.equal(m.captureStatus(composed.values["plumbing.supply"]), "done");
  assert.equal(m.captureStatus(composed.values["plumbing.drains"]), "skipped");
  assert.equal(m.nextToCapture(composed).section.id, "plumbing.heater");
  assert.equal(composed.values["plumbing.supply"].media.length, 1);
  const section = seq[0].section;
  assert.equal(section.comments.length, 5);
  const options = m.commentOptions(
    section,
    composed.values["plumbing.supply"],
    {
      comments: { "plumbing.supply": ["Saved earlier"] },
    },
  );
  assert.deepEqual(options.slice(-2), ["Saved earlier", "My note"]);
  let lib = m.addLibraryComment({}, section, "  Valve tagged  ");
  lib = m.addLibraryComment(lib, section, "valve tagged");
  assert.deepEqual(lib.comments["plumbing.supply"], ["Valve tagged"]);
  const custom = m.newSection("Pool");
  assert.equal(m.commentKey(custom), "custom");
  assert.equal(custom.comments.length, 5);
});

test("reports created before comments existed still get the quick comments", async () => {
  const m =
    await import("../../src/features/inspection-report/model/report-model.js");
  const draft = m.createDraft(
    m.planScope(
      request({
        propertyType: "Office",
        services: ["Property Condition Assessment (PCA)", "Thermal imaging"],
      }),
    ),
  );
  // An older saved plan: the same sections, but with no comments stored.
  for (const c of draft.categories)
    for (const s of c.sections) delete s.comments;
  const overview = draft.categories[0].sections[0];
  assert.equal(overview.id, "exterior.overview");
  assert.equal(m.commentOptions(overview).length, 5);
  assert.equal(m.commentOptions(overview)[0], "Trip hazard at walkway");
  const thermal = draft.categories.find((c) => c.id === "specialist")
    .sections[0];
  assert.equal(m.commentOptions(thermal)[0], "Missing insulation");
  const custom = { ...m.newSection("Pool"), comments: undefined };
  assert.equal(m.commentOptions(custom).length, 5);
  // Every checklist section in both templates offers suggestions.
  for (const t of ["residential", "commercial"])
    for (const c of m.planScope(
      request({
        propertyType: t === "residential" ? "Detached home" : "Office",
      }),
    ).categories)
      for (const s of c.sections)
        assert.equal(m.suggestedComments({ id: s.id }).length, 5, s.id);
});

test("AI description request sends the section's answers, comments and first 3 photos", () => {
  const overview = TEMPLATES.residential.categories[0].sections[0];
  const value = {
    ...valueOf({ values: {} }, overview.id),
    rating: "marginal",
    fields: { overall: "Fair", access: "Partially accessible", safety: "yes" },
    comments: ["Loose handrail at front steps"],
    description: "  shrubs touching siding ",
    media: [
      { path: "r/a.jpg", type: "image/jpeg" },
      { path: "r/walk.mp4", type: "video/mp4" },
      { path: "r/b.jpg", type: "image/jpeg" },
      { path: "r/c.png", type: "image/png" },
      { path: "r/d.jpg", type: "image/jpeg" },
    ],
  };
  const sent = aiRequest(overview, value, {
    category: "Exterior",
    propertyType: "Detached home",
  });
  assert.deepEqual(sent, {
    sectionId: "exterior.overview",
    category: "Exterior",
    section: "Property overview",
    hint: "Overall condition, access and visible safety concerns.",
    propertyType: "Detached home",
    rating: "marginal",
    fields: {
      "Overall condition": "Fair",
      "Property accessibility": "Partially accessible",
      "Safety concerns": "Yes",
    },
    comments: ["Loose handrail at front steps"],
    description: "shrubs touching siding",
  });
  assert.deepEqual(aiPhotoPaths(value), ["r/a.jpg", "r/b.jpg", "r/c.png"]);
  assert.equal(canDescribe(sent, []), true);

  const skipped = aiRequest(overview, {
    ...value,
    rating: "not_inspected",
    reason: "Not accessible",
  });
  assert.deepEqual(skipped.fields, {
    "Reason not inspected": "Not accessible",
  });

  const empty = aiRequest(overview, valueOf({ values: {} }, overview.id));
  assert.equal(canDescribe(empty, []), false);
  assert.equal(canDescribe(empty, ["r/a.jpg"]), true);
});

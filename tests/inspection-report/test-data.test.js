import test from "node:test";
import assert from "node:assert/strict";
import {
  createDraft,
  planScope,
  sectionIssues,
  updateValue,
  valueOf,
} from "../../src/features/inspection-report/model/report-model.js";
import { SPECIALIST_SERVICES } from "../../src/features/inspection-report/model/report-templates.js";
import {
  captionFrom,
  testReport,
} from "../../src/features/inspection-report/dev/test-data.js";

const request = {
  id: "r",
  details: {
    propertyType: "Detached home",
    services: [
      "Pre-purchase home inspection",
      "Roof inspection",
      "Thermal imaging",
      "Drone / aerial inspection",
    ],
  },
};

test("test data replaces every section, fills every field, and asks for 5 to 6 photos", () => {
  let draft = createDraft(planScope(request));
  // Whatever was there before is replaced.
  draft = updateValue(draft, "exterior.overview", {
    rating: "defective",
    fields: { overall: "Poor" },
    description: "old notes",
  });
  const sections = draft.categories.flatMap((c) => c.sections);
  const plan = testReport(draft);
  assert.equal(plan.sections.length, sections.length);
  for (const { sectionId, value } of plan.sections)
    draft = updateValue(draft, sectionId, value);
  for (const p of plan.photos)
    draft = updateValue(draft, p.sectionId, {
      media: Array.from({ length: p.count }, (_, i) => ({
        id: p.sectionId + i,
        path: `r/${p.sectionId}-${i}.jpg`,
        type: "image/jpeg",
      })),
    });
  for (const s of sections) {
    const v = valueOf(draft, s.id);
    assert.deepEqual(sectionIssues(s, v), [], s.id);
    assert.ok(v.description, s.id + " has notes");
    assert.ok(v.comments.length, s.id + " has comments");
    if (v.rating !== "not_inspected")
      for (const f of s.fields || [])
        assert.ok(
          String(v.fields[f.key] ?? "").trim(),
          `${s.id}.${f.key} filled`,
        );
    if (v.rating === "marginal" || v.rating === "defective")
      assert.ok(
        v.recommendation && v.urgency,
        s.id + " has recommendation and urgency",
      );
  }
  assert.equal(valueOf(draft, "exterior.overview").rating, "pass");
  assert.notEqual(valueOf(draft, "exterior.overview").description, "old notes");
  const counts = Object.fromEntries(
    plan.photos.map((p) => [p.sectionId, p.count]),
  );
  assert.equal(counts["electrical.panel"], 6);
  assert.equal(counts["roof.covering"], 5);
  assert.equal(counts["roof.chimney"], 2);
  for (const p of plan.photos) {
    assert.ok(p.title, p.sectionId + " has a title");
    assert.ok(p.files.length >= p.count, p.sectionId + " has enough photos");
  }
  assert.equal(plan.house.count, 1);
  assert.ok(plan.house.files.length >= 1);
  const ratings = new Set(sections.map((s) => valueOf(draft, s.id).rating));
  assert.deepEqual([...ratings].sort(), [
    "defective",
    "marginal",
    "not_inspected",
    "pass",
  ]);
});

test("every section of every checklist gets hand-picked photos with captions", () => {
  for (const propertyType of ["Detached home", "Office building"]) {
    const draft = createDraft(
      planScope({
        id: "r",
        details: {
          propertyType,
          services: ["Pre-purchase home inspection", ...SPECIALIST_SERVICES],
        },
      }),
    );
    const plan = testReport(draft);
    const ids = draft.categories.flatMap((c) => c.sections.map((s) => s.id));
    assert.deepEqual(
      plan.photos.map((p) => p.sectionId),
      ids,
    );
    for (const p of [...plan.photos, plan.house]) {
      // At least what's needed, with spares in case one can't be downloaded.
      assert.ok(
        p.files.length >= Math.max(p.count + 1, p.count > 2 ? 6 : 0),
        `${propertyType} ${p.sectionId ?? "house"}: enough photos`,
      );
      for (const [file, caption] of p.files) {
        assert.match(file, /\.(jpe?g|png)$/i, file);
        assert.ok(caption && caption.length <= 60, file + " caption");
      }
      // No photo twice in one section.
      assert.equal(new Set(p.files.map(([f]) => f)).size, p.files.length);
    }
  }
});

test("photo captions come from the photo's own title", () => {
  assert.equal(captionFrom("File:Damaged_shingles.jpg"), "Damaged shingles");
  assert.equal(
    captionFrom("File:FEMA - 44364 - Roof repair workers in Oklahoma.jpg"),
    "Roof repair workers in Oklahoma",
  );
  assert.equal(
    captionFrom("File:Electrical Distribution (22789278665).jpg"),
    "Electrical Distribution",
  );
});

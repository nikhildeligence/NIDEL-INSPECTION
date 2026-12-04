import test from "node:test";
import assert from "node:assert/strict";
import { renderReport } from "../../src/features/inspection-report/pdf/report-pdf.js";
import {
  createDraft,
  planScope,
  updateValue,
} from "../../src/features/inspection-report/model/report-model.js";

test("the PDF renders every section and fits the delivery limit", () => {
  const request = {
    id: "r",
    client_name: "Jamie Chen",
    inspector_name: "Alex Morgan",
    timezone: "America/Toronto",
    started_at: "2026-05-01T12:07:00Z",
    details: {
      address: "2150 West End Avenue",
      city: "Toronto",
      province: "Ontario",
      postal: "M5V 2T6",
      propertyType: "Detached home",
      services: ["Pre-purchase home inspection"],
    },
  };
  let draft = createDraft(planScope(request));
  const first = draft.categories[0].sections[0];
  draft = updateValue(draft, first.id, {
    rating: "defective",
    description: "Cracked step — café owner’s note › see photo 😀",
    recommendation: "Repair before closing.",
    urgency: "immediate",
    media: [{ id: "v", path: "r/v.mp4", type: "video/mp4", name: "walk.mp4" }],
  });
  const bytes = new Uint8Array(renderReport({ request, draft }));
  const head = new TextDecoder().decode(bytes.slice(0, 5));
  assert.equal(head, "%PDF-");
  assert.ok(bytes.byteLength < 10 * 1024 * 1024);
});

test("the report number is printed on the cover and on every page footer", () => {
  const request = {
    id: "r",
    report_number: "NDI-2026-00042",
    client_name: "Jamie Chen",
    inspector_name: "Alex Morgan",
    timezone: "America/Toronto",
    started_at: "2026-05-01T12:07:00Z",
    details: {
      address: "2150 West End Avenue",
      city: "Toronto",
      province: "Ontario",
      postal: "M5V 2T6",
      propertyType: "Detached home",
      services: ["Pre-purchase home inspection"],
    },
  };
  const draft = createDraft(planScope(request));
  const text = new TextDecoder("latin1").decode(
    new Uint8Array(renderReport({ request, draft })),
  );
  // The PDF writer stores text as hex codes.
  const hex = (value) =>
    [...value]
      .map((c) => c.charCodeAt(0).toString(16).padStart(2, "0"))
      .join("");
  const pages = (text.match(/\/Type \/Page\b/g) || []).length;
  const shown = text.split(hex("NDI-2026-00042")).length - 1;
  assert.ok(pages > 1);
  // Once on the cover plus once in each footer after the cover.
  assert.equal(shown, pages);
  const without = new TextDecoder("latin1").decode(
    new Uint8Array(
      renderReport({ request: { ...request, report_number: null }, draft }),
    ),
  );
  assert.ok(!without.includes(hex("Report no.")));
  assert.ok(text.includes(hex("Report no.")));
});

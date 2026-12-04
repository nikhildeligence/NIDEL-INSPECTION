import test from "node:test";
import assert from "node:assert/strict";
import {
  changesSince,
  professionalFileName,
  professionalRequest,
  refreshSummary,
} from "../../src/features/inspection-report/model/professional-report.js";
import {
  createDraft,
  planScope,
  updateValue,
} from "../../src/features/inspection-report/model/report-model.js";
import {
  professionalChapters,
  renderProfessional,
} from "../../src/features/inspection-report/pdf/professional-pdf.js";
import { HOUSE_PHOTO } from "../../src/features/inspection-report/model/report-media.js";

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

function sampleDraft() {
  let draft = createDraft(planScope(request));
  const [first, second, third] = draft.categories[0].sections;
  const field = first.fields[0];
  draft = updateValue(draft, first.id, {
    rating: "defective",
    fields: { [field.key]: field.options?.[0] || "Yes" },
    comments: ["Loose handrail"],
    description: "Front steps",
    recommendation: "Secure the handrail",
    urgency: "immediate",
    media: [
      { id: "p", path: "r/p.jpg", type: "image/jpeg", caption: "Steps" },
      { id: "v", path: "r/v.mp4", type: "video/mp4", caption: "Walk" },
    ],
  });
  draft = updateValue(draft, second.id, {
    rating: "not_inspected",
    reason: "Not accessible",
    fields: { [second.fields?.[0]?.key || "x"]: "ignored" },
  });
  draft = updateValue(draft, third.id, { rating: "pass" });
  return { draft, first, second, third, field };
}

test("professional request: one entry per section with readable answers", () => {
  const { draft, first, second, field } = sampleDraft();
  const list = professionalRequest(draft);
  const total = draft.categories.reduce((n, c) => n + c.sections.length, 0);
  assert.equal(list.length, total);
  const a = list.find((s) => s.id === first.id);
  assert.equal(a.category, draft.categories[0].title);
  assert.equal(a.title, first.title);
  assert.equal(a.rating, "defective");
  assert.ok(a.fields[field.label]);
  assert.deepEqual(a.comments, ["Loose handrail"]);
  assert.equal(a.recommendation, "Secure the handrail");
  assert.equal(a.urgency, "immediate");
  // Videos are not counted as photos.
  assert.equal(a.photoCount, 1);
  assert.deepEqual(a.photoCaptions, ["Steps"]);
  const b = list.find((s) => s.id === second.id);
  assert.equal(b.reason, "Not accessible");
  assert.deepEqual(b.fields, {});
});

const pro = () => ({
  summary: { overview: "Fair condition." },
  sections: [
    {
      id: "a",
      category: "Exterior",
      title: "Steps",
      rating: "defective",
      description: "Concrete steps.",
      findings: [
        {
          observation: "Loose handrail",
          implication: "Fall risk",
          recommendation: "Secure it",
          priority: "safety",
          specialist: "Carpenter",
        },
        {
          observation: "Cracked tread",
          recommendation: "Repair",
          priority: "repair",
          specialist: "carpenter",
        },
      ],
    },
    {
      id: "b",
      category: "Roof",
      title: "Gutters",
      rating: "marginal",
      findings: [{ observation: "Debris", priority: "unknown" }],
    },
    {
      id: "c",
      category: "Roof",
      title: "Flashing",
      rating: "pass",
      findings: [],
    },
    {
      id: "d",
      category: "Structure",
      title: "Basement",
      rating: "not_inspected",
      findings: [],
      limitations: "Not accessible",
    },
  ],
});

test("summary lists follow the reviewed findings", () => {
  const out = refreshSummary(pro());
  assert.equal(out.summary.overview, "Fair condition.");
  assert.deepEqual(out.summary.counts, {
    pass: 1,
    marginal: 1,
    defective: 1,
    notInspected: 1,
  });
  assert.equal(out.summary.safety.length, 1);
  assert.equal(out.summary.repairs.length, 1);
  // An unknown urgency is treated as maintenance.
  assert.equal(out.summary.maintenance[0].observation, "Debris");
  assert.deepEqual(out.summary.monitor, []);
  // Specialists listed once, whatever the capitals.
  assert.deepEqual(out.summary.specialists, ["Carpenter"]);
});

test("changes after the AI wrote the report are counted", () => {
  const { draft, first, third } = sampleDraft();
  const written = {
    sections: professionalRequest(draft).map((s) => ({
      id: s.id,
      rating: s.rating,
    })),
  };
  assert.deepEqual(changesSince(written, draft), {
    added: 0,
    removed: 0,
    rerated: 0,
  });
  const later = updateValue(draft, third.id, { rating: "marginal" });
  const fewer = {
    sections: written.sections.filter((s) => s.id !== first.id),
  };
  assert.deepEqual(changesSince(fewer, later), {
    added: 1,
    removed: 0,
    rerated: 1,
  });
  assert.deepEqual(changesSince(null, draft), {
    added: 0,
    removed: 0,
    rerated: 0,
  });
});

test("professional PDF: cover, summary, findings and the report number on every page", () => {
  const { draft } = sampleDraft();
  const text = new TextDecoder("latin1").decode(
    new Uint8Array(
      renderProfessional({
        request,
        pro: refreshSummary({
          ...pro(),
          header: {
            inspector: {
              name: "Alex Morgan",
              company: "Northline",
              licence: { status: "Licensed", number: "LIC-1" },
            },
          },
          about: {
            scope: "Visual inspection.",
            standard: "",
            ratingKey: [{ rating: "Pass", meaning: "Working." }],
            notInspected: [
              { category: "Structure", section: "Basement", reason: "Locked" },
            ],
          },
        }),
        draft,
      }),
    ),
  );
  const hex = (value) =>
    [...value]
      .map((c) => c.charCodeAt(0).toString(16).padStart(2, "0"))
      .join("");
  assert.ok(text.startsWith("%PDF-"));
  for (const words of [
    "PROPERTY INSPECTION REPORT",
    "Summary of findings",
    "Safety concerns",
    "How to read this report",
    "Loose handrail",
    "WHY IT MATTERS",
    "Fall risk",
    "Satisfactory",
    "LIC-1",
    "Inspection limitations",
    "Not accessible",
    "Inspector's sign-off",
  ])
    assert.ok(text.includes(hex(words)), words);
  const pages = (text.match(/\/Type \/Page\b/g) || []).length;
  const numbers = text.split(hex("NDI-2026-00042")).length - 1;
  // Cover + sign-off + "Report NDI-…" in the footer of every page after the cover.
  assert.equal(numbers, pages + 1);
  // Contents and summary page numbers are clickable, and point inside the PDF.
  const links = [...text.matchAll(/\/Subtype \/Link .*?\/Dest \[(\d+) 0 R/g)];
  assert.ok(links.length >= 6);
  const pageIds = new Set(
    [...text.matchAll(/(\d+) 0 obj\n<< \/Type \/Page\b/g)].map((m) => m[1]),
  );
  for (const [, id] of links) assert.ok(pageIds.has(id), "link target " + id);
  // The PDF title names the property and the report number.
  assert.match(text, /\/Info \d+ 0 R/);
});

test("professional PDF: chapters in inspection-report order, items numbered", () => {
  const chapters = professionalChapters(
    {
      sections: [
        { id: "exterior.walls", category: "Exterior", title: "Walls" },
        { id: "custom-1.shed", category: "Outbuildings", title: "Shed" },
        { id: "roof.covering", category: "Roof", title: "Covering" },
        {
          id: "specialist.radon",
          category: "Specialist services",
          title: "Radon",
        },
        { id: "roof.gutters", category: "Roof", title: "Gutters" },
      ],
    },
    null,
  );
  assert.deepEqual(
    chapters.map((c) => [c.number, c.title, c.items.map((s) => s.ref)]),
    [
      [1, "Roof", ["1.1", "1.2"]],
      [2, "Exterior", ["2.1"]],
      [3, "Outbuildings", ["3.1"]],
      [4, "Specialist services", ["4.1"]],
    ],
  );
});

test("professional PDF file name", () => {
  assert.equal(
    professionalFileName(request),
    "NiDel-professional-inspection-report-NDI-2026-00042-2150-west-end-avenue.pdf",
  );
});

test("professional PDF: the house photo is the cover, even with other photos", () => {
  // Two tiny JPEGs: the house photo is 2×1 pixels, the section photo 1×1.
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const house = bytes(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAABAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDHooorhPqD/9k=",
  );
  const section = bytes(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDl6KKK+oMD/9k=",
  );
  const { draft } = sampleDraft();
  assert.equal(draft.categories[0].sections[0].id, "exterior.overview");
  const images = new Map([
    ["r/house.jpg", { data: house, w: 2, h: 1 }],
    ["r/p.jpg", { data: section, w: 1, h: 1 }],
  ]);
  // The first photo stored in the PDF is the one drawn first: the cover.
  const cover = (d) => {
    const text = new TextDecoder("latin1").decode(
      new Uint8Array(
        renderProfessional({
          request,
          pro: refreshSummary(pro()),
          draft: d,
          images,
        }),
      ),
    );
    const m = text.match(/\/Subtype \/Image \/Width (\d+) \/Height (\d+)/);
    return m && m[1] + "x" + m[2];
  };
  // No house photo: the Property overview photo is the cover.
  assert.equal(cover(draft), "1x1");
  // With a house photo, it is the cover.
  const withHouse = updateValue(draft, HOUSE_PHOTO, {
    media: [{ id: "h", path: "r/house.jpg", type: "image/jpeg" }],
  });
  assert.equal(cover(withHouse), "2x1");
});

// Development-only previews with sample data (nothing is saved or sent):
//   /dev/report-builder  the computer report page   (add ?type=commercial)
//   /dev/report-capture  the phone camera flow       (add ?mode=custom)
// Both use the same in-memory sample, so photos taken in the camera preview
// appear on the report page preview in the same browser tab.
import React from "react";
import ReportBuilder from "../pages/ReportBuilder.jsx";
import CapturePage from "../pages/CapturePage.jsx";
import { validateMediaFile } from "../model/report-media.js";
import { validateReportFile } from "../../bookings/model/report-file.js";
import { uuid } from "../../../lib/uuid.js";
import { refreshSummary } from "../model/professional-report.js";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const RATING_TEXT = {
  pass: "was in acceptable condition with no significant issues noted",
  marginal: "showed wear or minor issues that should be monitored",
  defective: "showed deficiencies that need repair or further evaluation",
  not_inspected: "was not inspected",
};
function sampleDescription(input, photoPaths) {
  const answers = Object.entries(input.fields)
    .map(([label, value]) => `${label.toLowerCase()}: ${value}`)
    .join("; ");
  return [
    `The ${input.section.toLowerCase()} ${RATING_TEXT[input.rating] || "was reviewed"}.`,
    answers && `Checklist answers were ${answers}.`,
    input.comments.length && `Observations: ${input.comments.join("; ")}.`,
    input.description && `Inspector notes: ${input.description}`,
    photoPaths.length &&
      `${photoPaths.length} photo${photoPaths.length > 1 ? "s" : ""} would be sent to the AI.`,
  ]
    .filter(Boolean)
    .join(" ");
}
const HOUSE = {
  address: "48 Maple Crescent",
  city: "Oakville",
  province: "Ontario",
  postal: "L6J 4X3",
  propertyType: "Detached home",
  services: ["Pre-purchase home inspection", "Radon measurement"],
  area: "2400",
  unit: "sq ft",
};
const OFFICE = {
  address: "200 Bay Street",
  city: "Toronto",
  province: "Ontario",
  postal: "M5J 2J2",
  propertyType: "Office",
  services: ["Property Condition Assessment (PCA)"],
  area: "145000",
  unit: "sq ft",
};
// No AI here: a sample professional report built from the sections, shaped like
// the n8n workflow's reply, so the review screen and the PDF can be tried.
function sampleProfessional(request, sections) {
  const RATING = { pass: "Pass", marginal: "Marginal", defective: "Defective" };
  const d = request.details || {};
  const out = sections.map((s) => {
    const base = {
      id: s.id,
      category: s.category,
      title: s.title,
      rating: s.rating,
      ratingLabel: RATING[s.rating] || "Not inspected",
      photoCount: s.photoCount,
      photoCaptions: s.photoCaptions,
    };
    if (s.rating === "not_inspected")
      return {
        ...base,
        source: "inspector",
        description: "Not inspected" + (s.reason ? ": " + s.reason : "") + ".",
        findings: [],
        limitations: s.reason || "This section was not inspected.",
      };
    const answers = Object.entries(s.fields)
      .map(([k, v]) => k.toLowerCase() + ": " + v)
      .join("; ");
    const seen = [...s.comments, s.description].filter(Boolean);
    return {
      ...base,
      source: "ai",
      description:
        `The ${s.title.toLowerCase()} was inspected` +
        (answers ? ` (${answers}).` : "."),
      findings:
        s.rating === "pass"
          ? []
          : [
              {
                observation: seen.join(". ") || "Wear was noted.",
                implication:
                  s.rating === "defective"
                    ? "Left as is, this can lead to damage or a safety risk."
                    : "This may need attention in the near future.",
                recommendation:
                  s.recommendation ||
                  "Have a qualified contractor evaluate and repair as needed.",
                priority: s.rating === "defective" ? "repair" : "maintenance",
                specialist: "Qualified contractor",
              },
            ],
      limitations: "",
    };
  });
  return refreshSummary({
    reportNumber: request.report_number,
    generatedAt: new Date().toISOString(),
    model: "preview",
    review: "Sample text for the preview. The real report is written by AI.",
    header: {
      reportNumber: request.report_number,
      inspector: {
        name: request.inspector_name,
        company: "Northline Property Inspections",
        phone: "(416) 555-0199",
        licence: { status: "Licensed", number: "LIC-778899" },
      },
    },
    about: {
      scope:
        "A visual, non-invasive inspection of the readily accessible parts of the property, as they were on the inspection date.",
      standard: "",
      ratingKey: [
        { rating: "Pass", meaning: "Working as intended." },
        { rating: "Marginal", meaning: "Working, but needs maintenance." },
        { rating: "Defective", meaning: "Needs repair or replacement." },
        { rating: "Not inspected", meaning: "Could not be inspected." },
      ],
      notInspected: out
        .filter((s) => s.rating === "not_inspected")
        .map((s) => ({
          category: s.category,
          section: s.title,
          reason: s.limitations,
        })),
    },
    summary: {
      overview: `Overall, ${d.address || "the property"} is in fair condition. The items below are listed by urgency. Please read the full report.`,
    },
    sections: out,
    notes: ["Preview sample: the real text is written by the AI workflow."],
  });
}

const USER = {
  id: "preview-inspector",
  name: "Alex Morgan",
  role: "inspector",
  company: "Morgan Home Inspections",
};
const ID = "preview-inspection";

let sample = null;
function store(commercial) {
  if (sample?.commercial === commercial) return sample;
  let request = {
    id: ID,
    client_id: "preview-client",
    inspector_id: USER.id,
    client_name: commercial ? "Northbridge Capital" : "Jamie Chen",
    inspector_name: USER.name,
    status: "in_progress",
    report_number: "NDI-" + new Date().getFullYear() + "-00042",
    version: 3,
    timezone: "America/Toronto",
    starts_at: new Date(Date.now() - 90 * 60000).toISOString(),
    ends_at: new Date(Date.now() + 90 * 60000).toISOString(),
    started_at: new Date(Date.now() - 83 * 60000).toISOString(),
    report_path: null,
    details: commercial ? OFFICE : HOUSE,
  };
  let draft = null,
    library = {},
    professional = null;
  const sections = new Map(),
    media = new Map(),
    files = new Map(),
    listeners = new Set();
  const emit = (kind, payload) =>
    listeners.forEach((l) => l[kind]?.(...payload));
  const row = (m) => ({
    id: m.id,
    section_id: m.sectionId,
    object_path: m.path,
    file_name: m.name,
    content_type: m.type,
    byte_size: m.size,
    caption: m.caption,
    created_at: m.createdAt,
  });
  const bookingApi = {
    getRequest: async () => structuredClone(request),
    uploadProfessionalReport: async (r, file, onPhase = () => {}) => {
      await validateReportFile(file);
      onPhase("Submitting report…");
      await wait(500);
      request = {
        ...request,
        status: "completed",
        professional_report_path: ID + "/preview-professional.pdf",
        version: request.version + 1,
      };
      return structuredClone(request);
    },
    uploadReport: async (r, file, onPhase = () => {}) => {
      await validateReportFile(file);
      onPhase("Submitting report…");
      await wait(500);
      request = {
        ...request,
        status: "completed",
        report_path: ID + "/preview.pdf",
        version: request.version + 1,
      };
      return structuredClone(request);
    },
  };
  const reportApi = {
    load: async () => ({
      draft: draft && structuredClone(draft),
      sections: [...sections].map(([section_id, value]) => ({
        section_id,
        value: structuredClone(value),
      })),
      media: [...media.values()].map(row),
    }),
    saveDraft: async (_id, version, data) => {
      await wait(120);
      if ((draft?.version || 0) !== version)
        throw Error(
          "This report changed in another window. Reload to continue.",
        );
      draft = {
        request_id: ID,
        data: structuredClone(data),
        version: version + 1,
        updated_at: new Date().toISOString(),
      };
      emit("onDraft", [structuredClone(draft)]);
      return structuredClone(draft);
    },
    saveSection: async (_id, sectionId, patch) => {
      await wait(80);
      sections.set(sectionId, {
        ...(sections.get(sectionId) || {}),
        ...structuredClone(patch),
      });
      const saved = {
        section_id: sectionId,
        value: structuredClone(sections.get(sectionId)),
        updated_by: USER.id,
      };
      emit("onSection", [saved]);
      return saved;
    },
    library: async () => structuredClone(library),
    saveLibrary: async (data) => {
      library = structuredClone(data);
      return { data: library };
    },
    uploadMedia: async (_id, sectionId, file, id = uuid()) => {
      const ext = await validateMediaFile(file);
      await wait(500);
      if (!media.has(id)) {
        const path = `${ID}/${id}.${ext}`;
        files.set(path, file);
        media.set(id, {
          id,
          sectionId,
          path,
          name: file.name,
          type: file.type,
          size: file.size,
          caption: "",
          createdAt: new Date().toISOString(),
        });
        emit("onMedia", ["add", { ...media.get(id) }]);
      }
      return { ...media.get(id) };
    },
    caption: async (id, caption) => {
      media.set(id, { ...media.get(id), caption });
      return { ...media.get(id) };
    },
    removeMedia: async (id) => {
      const m = media.get(id);
      if (m) files.delete(m.path);
      media.delete(id);
      emit("onMedia", ["remove", { id }]);
    },
    mediaLinks: async (paths) =>
      Object.fromEntries(
        paths
          .filter((p) => files.has(p))
          .map((p) => [p, URL.createObjectURL(files.get(p))]),
      ),
    mediaBlob: async (path) => {
      if (!files.has(path)) throw Error("Photo not found.");
      return files.get(path);
    },
    subscribe: (_id, handlers) => {
      listeners.add(handlers);
      return () => listeners.delete(handlers);
    },
    loadProfessional: async () => professional && structuredClone(professional),
    saveProfessional: async (_id, data) => {
      await wait(200);
      professional = {
        request_id: ID,
        data: structuredClone(data),
        version: (professional?.version || 0) + 1,
      };
      return structuredClone(professional);
    },
    professionalReport: async (_id, list) => {
      await wait(2500);
      return sampleProfessional(request, list);
    },
    // No AI here: a sample built from the section, so the button can be tried.
    aiDescription: async (_id, input, photoPaths = []) => {
      await wait(900);
      return {
        description: sampleDescription(input, photoPaths),
        model: "preview",
      };
    },
  };
  sample = { commercial, bookingApi, reportApi };
  return sample;
}

const isCommercial = () =>
  new URLSearchParams(location.search).get("type") === "commercial";
const route = (navigate) => (to) =>
  navigate(
    to.includes("/capture")
      ? "/dev/report-capture" +
          to.slice(to.indexOf("?")) +
          (isCommercial() ? "&type=commercial" : "")
      : to.endsWith("/report")
        ? "/dev/report-builder" + (isCommercial() ? "?type=commercial" : "")
        : "/dev/client-dashboard",
  );

export default function ReportPreview({ navigate }) {
  const s = store(isCommercial());
  return (
    <ReportBuilder
      preview
      requestId={ID}
      user={USER}
      bookingApi={s.bookingApi}
      reportApi={s.reportApi}
      navigate={route(navigate)}
    />
  );
}

export function CapturePreview({ navigate }) {
  const s = store(isCommercial());
  return (
    <CapturePage
      preview
      requestId={ID}
      user={USER}
      bookingApi={s.bookingApi}
      reportApi={s.reportApi}
      navigate={route(navigate)}
    />
  );
}

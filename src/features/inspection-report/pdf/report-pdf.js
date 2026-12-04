/*
REPORT PDF: builds the client's PDF in the browser from the saved draft.
Layout: cover page with the summary, a findings summary, then every section with
its answers, description, recommendation and photos. Photos are resized for the
PDF only; the original files stay untouched in storage. If the PDF is over the
10 MB delivery limit, photos are made smaller and the PDF is built again.
Loaded only when a PDF is needed. Uses the app's own small PDF writer (minipdf.js).
*/
import { MiniPdf } from "./minipdf.js";
import {
  formatTime,
  serviceSummary,
} from "../../bookings/model/booking-model.js";
import {
  formatFieldValue,
  ratingLabel,
  reportFileName,
  summary,
  valueOf,
} from "../model/report-model.js";
import { URGENCY } from "../model/report-templates.js";
import { isVideo } from "../model/report-media.js";

const W = 612,
  H = 792,
  M = 48,
  CONTENT = W - 2 * M,
  BOTTOM = H - 64;
const C = {
  ink: [38, 56, 46],
  muted: [104, 119, 109],
  line: [223, 230, 218],
  brand: [40, 76, 57],
  soft: [238, 245, 239],
  white: [255, 255, 255],
  pass: [47, 122, 75],
  passBg: [231, 244, 235],
  marginal: [150, 96, 12],
  marginalBg: [253, 243, 225],
  defective: [163, 48, 31],
  defectiveBg: [253, 236, 234],
  ni: [75, 86, 80],
  niBg: [238, 241, 238],
};
const RATING_COLORS = {
  pass: [C.pass, C.passBg],
  marginal: [C.marginal, C.marginalBg],
  defective: [C.defective, C.defectiveBg],
  not_inspected: [C.ni, C.niBg],
};
const MAX_BYTES = 9.5 * 1024 * 1024;
const LEVELS = [
  { size: 1400, quality: 0.72 },
  { size: 1000, quality: 0.6 },
  { size: 720, quality: 0.5 },
];

// The built-in PDF fonts cover Western European characters only.
const CP1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const safe = (value) =>
  String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[‘’]/g, "'")
    .replace(/[^\n\x20-\xff]/g, (ch) => (CP1252.includes(ch) ? ch : "?"));

function photosOf(draft) {
  return draft.categories.flatMap((c) =>
    c.sections.flatMap((s) =>
      valueOf(draft, s.id).media.filter((m) => !isVideo(m)),
    ),
  );
}

async function loadAll(items, loadMedia, onPhase) {
  const blobs = new Map();
  let done = 0;
  const queue = [...items];
  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      try {
        blobs.set(item.path, await loadMedia(item.path));
      } catch {
        blobs.set(item.path, null);
      }
      onPhase(`Preparing photos (${++done} of ${items.length})…`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
  return blobs;
}

async function resize(blob, { size, quality }) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return {
    data: canvas.toDataURL("image/jpeg", quality),
    w: canvas.width,
    h: canvas.height,
  };
}

async function prepare(blobs, level) {
  const images = new Map();
  for (const [path, blob] of blobs) {
    if (!blob) continue;
    try {
      images.set(path, await resize(blob, level));
    } catch {
      // Unreadable image: left out of the PDF, the original stays in storage.
    }
  }
  return images;
}

export function renderReport({
  request,
  draft,
  inspector,
  images = new Map(),
  issuedAt = new Date(),
}) {
  const doc = new MiniPdf();
  const d = request.details || {};
  const stats = summary(draft);
  let y = M;

  const fill = (rgb) => doc.setFillColor(...rgb);
  const stroke = (rgb) => doc.setDrawColor(...rgb);
  const ink = (rgb) => doc.setTextColor(...rgb);
  const font = (size, style = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
  };
  const newPage = () => {
    doc.addPage();
    y = M;
  };
  const ensure = (height) => {
    if (y + height > BOTTOM) newPage();
  };
  const write = (value, x, top, opts = {}) =>
    doc.text(safe(value), x, top, { baseline: "top", ...opts });
  // Wrapped text that continues on the next page when needed.
  const paragraph = (
    value,
    {
      size = 10,
      color = C.ink,
      style = "normal",
      x = M,
      width = CONTENT,
      gap = 1.35,
    } = {},
  ) => {
    font(size, style);
    ink(color);
    const lines = doc.splitTextToSize(safe(value), width);
    for (const line of lines) {
      ensure(size * gap);
      doc.text(line, x, y, { baseline: "top" });
      y += size * gap;
    }
  };
  const pill = (rating, right, top) => {
    const [text, bg] = RATING_COLORS[rating] || [C.muted, C.niBg];
    const label = ratingLabel(rating);
    font(8.5, "bold");
    const w = doc.getTextWidth(label) + 16;
    fill(bg);
    doc.roundedRect(right - w, top, w, 16, 8, 8, "F");
    ink(text);
    write(label, right - w + 8, top + 4);
    return w;
  };
  const rule = () => {
    stroke(C.line);
    doc.setLineWidth(0.6);
    doc.line(M, y, W - M, y);
  };

  // Cover
  fill(C.brand);
  doc.rect(0, 0, W, 150, "F");
  font(11, "bold");
  ink(C.white);
  write("NIDEL INSPECT", M, 44);
  font(28, "bold");
  write("Basic inspection report", M, 74);
  font(11);
  write(serviceSummary(d) || "Inspection", M, 112);
  y = 186;
  paragraph(d.address || "Property", { size: 20, style: "bold" });
  paragraph([d.city, d.province, d.postal].filter(Boolean).join(", "), {
    size: 11,
    color: C.muted,
  });
  y += 18;
  const facts = [
    ...(request.report_number ? [["Report no.", request.report_number]] : []),
    ["Client", request.client_name],
    [
      "Inspector",
      [inspector?.name || request.inspector_name, inspector?.company]
        .filter(Boolean)
        .join(" · "),
    ],
    [
      "Inspection date",
      formatTime(request.started_at || request.starts_at, request.timezone),
    ],
    [
      "Property type",
      [d.propertyType, d.area ? `${d.area} ${d.unit || ""}` : ""]
        .filter(Boolean)
        .join(" · "),
    ],
    ["Report issued", formatTime(issuedAt, request.timezone)],
  ];
  for (const [label, value] of facts) {
    font(9.5);
    ink(C.muted);
    write(label, M, y);
    font(10.5, "bold");
    ink(C.ink);
    const lines = doc.splitTextToSize(safe(value || "—"), CONTENT - 130);
    doc.text(lines, M + 130, y, { baseline: "top" });
    y += Math.max(1, lines.length) * 14 + 8;
  }
  y += 14;
  const boxes = [
    ["Defective", stats.defective, "defective"],
    ["Marginal", stats.marginal, "marginal"],
    ["Passed", stats.passed, "pass"],
    ["Not inspected", stats.notInspected, "not_inspected"],
  ];
  const bw = (CONTENT - 3 * 10) / 4;
  boxes.forEach(([label, count, key], i) => {
    const [text, bg] = RATING_COLORS[key];
    const x = M + i * (bw + 10);
    fill(bg);
    doc.roundedRect(x, y, bw, 70, 8, 8, "F");
    font(24, "bold");
    ink(text);
    write(String(count), x + 14, y + 12);
    font(9.5);
    write(label, x + 14, y + 46);
  });
  y += 96;
  paragraph(
    `${stats.sections} section${stats.sections === 1 ? "" : "s"} reviewed across ${draft.categories.length} categor${draft.categories.length === 1 ? "y" : "ies"}, with ${stats.photos} photo${stats.photos === 1 ? "" : "s"}.`,
    { size: 10.5, color: C.ink },
  );
  y += 10;
  paragraph(
    "This report describes the visible condition of the property on the inspection date, based on a non-invasive visual inspection. It is not a guarantee, warranty or insurance policy. Sections marked Not inspected were not evaluated. Contact your inspector with any questions about this report.",
    { size: 9, color: C.muted },
  );

  // Summary of findings
  newPage();
  font(18, "bold");
  ink(C.ink);
  write("Summary of findings", M, y);
  y += 30;
  if (!stats.findings.length) {
    paragraph("No defective or marginal items were recorded.", {
      color: C.muted,
    });
  }
  for (const { category, section, value } of stats.findings) {
    ensure(54);
    pill(value.rating, W - M, y);
    font(11.5, "bold");
    ink(C.ink);
    const title = doc.splitTextToSize(
      safe(`${category.title} › ${section.title}`),
      CONTENT - 110,
    );
    doc.text(title, M, y + 1, { baseline: "top" });
    y += title.length * 15 + 4;
    const urgency = URGENCY.find((u) => u.id === value.urgency)?.label;
    if (urgency)
      paragraph("Urgency: " + urgency, {
        size: 9.5,
        color: C.muted,
        style: "bold",
      });
    if (value.comments?.length)
      paragraph("Observations: " + value.comments.join(" · "), {
        size: 9.5,
        color: C.brand,
        style: "bold",
      });
    if (value.description) paragraph(value.description, { size: 10 });
    if (value.recommendation)
      paragraph("Recommendation: " + value.recommendation, {
        size: 10,
        style: "italic",
      });
    y += 8;
    rule();
    y += 12;
  }

  // Sections by category: the first starts a new page, the rest follow on.
  newPage();
  draft.categories.forEach((category, i) => {
    if (i) {
      y += 6;
      ensure(150);
    }
    fill(C.soft);
    doc.roundedRect(M, y, CONTENT, 34, 8, 8, "F");
    font(15, "bold");
    ink(C.brand);
    write(category.title, M + 14, y + 10);
    y += 50;
    if (!category.sections.length)
      paragraph("No sections recorded.", { color: C.muted });
    for (const section of category.sections) {
      const value = valueOf(draft, section.id);
      ensure(64);
      pill(value.rating, W - M, y);
      font(13, "bold");
      ink(C.ink);
      const title = doc.splitTextToSize(safe(section.title), CONTENT - 110);
      doc.text(title, M, y, { baseline: "top" });
      y += title.length * 16 + 2;
      if (section.subtitle)
        paragraph(section.subtitle, { size: 9, color: C.muted });
      y += 6;
      if (value.rating === "not_inspected") {
        paragraph("Not inspected: " + (value.reason || "reason not given"), {
          size: 10,
          style: "bold",
          color: C.ni,
        });
      } else {
        const rows = (section.fields || [])
          .map((f) => [f.label, formatFieldValue(f, value.fields?.[f.key])])
          .filter(([, v]) => v !== "—");
        const colW = (CONTENT - 20) / 2;
        for (let i = 0; i < rows.length; i += 2) {
          const pair = rows.slice(i, i + 2);
          const heights = pair.map(([, v]) => {
            font(10.5, "bold");
            return doc.splitTextToSize(safe(v), colW).length;
          });
          const rowH = 13 + Math.max(...heights) * 13 + 6;
          ensure(rowH);
          pair.forEach(([label, v], j) => {
            const x = M + j * (colW + 20);
            font(8.5);
            ink(C.muted);
            write(label, x, y);
            font(10.5, "bold");
            ink(C.ink);
            doc.text(doc.splitTextToSize(safe(v), colW), x, y + 12, {
              baseline: "top",
            });
          });
          y += rowH;
        }
      }
      if (value.comments?.length) {
        y += 2;
        paragraph("Observations: " + value.comments.join(" · "), {
          size: 10,
          style: "bold",
          color: C.brand,
        });
      }
      if (value.description) {
        y += 2;
        paragraph(value.description, { size: 10.5 });
      }
      if (value.recommendation) {
        y += 4;
        const urgency = URGENCY.find((u) => u.id === value.urgency)?.label;
        paragraph(
          `Recommendation${urgency ? " (" + urgency + ")" : ""}: ${value.recommendation}`,
          {
            size: 10,
            style: "italic",
            color: C.ink,
          },
        );
      }
      const photos = value.media.filter(
        (m) => !isVideo(m) && images.has(m.path),
      );
      const videos = value.media.filter(isVideo);
      const cellW = (CONTENT - 12) / 2;
      for (let i = 0; i < photos.length; i += 2) {
        const pair = photos.slice(i, i + 2).map((m) => {
          const img = images.get(m.path);
          const scale = Math.min(cellW / img.w, 210 / img.h);
          font(8.5);
          const caption = m.caption
            ? doc.splitTextToSize(safe(m.caption), cellW)
            : [];
          return { m, img, w: img.w * scale, h: img.h * scale, caption };
        });
        const rowH =
          Math.max(
            ...pair.map(
              (p) => p.h + (p.caption.length ? p.caption.length * 11 + 6 : 0),
            ),
          ) + 12;
        y += 6;
        ensure(rowH);
        pair.forEach((p, j) => {
          const x = M + j * (cellW + 12);
          doc.addImage(p.img.data, "JPEG", x, y, p.w, p.h, p.m.path, "FAST");
          stroke(C.line);
          doc.setLineWidth(0.5);
          doc.rect(x, y, p.w, p.h);
          if (p.caption.length) {
            font(8.5);
            ink(C.muted);
            doc.text(p.caption, x, y + p.h + 5, { baseline: "top" });
          }
        });
        y += rowH;
      }
      if (videos.length)
        paragraph(
          `${videos.length} video${videos.length > 1 ? "s" : ""} recorded for this section (${videos.map((v) => v.caption || v.name).join(", ")}). Ask your inspector for a copy.`,
          { size: 9, color: C.muted },
        );
      const missing = value.media.filter(
        (m) => !isVideo(m) && !images.has(m.path),
      ).length;
      if (missing)
        paragraph(
          `${missing} photo${missing > 1 ? "s" : ""} could not be included in this PDF.`,
          { size: 9, color: C.muted },
        );
      y += 12;
      rule();
      y += 16;
    }
  });

  // Footer on every page after the cover
  const pages = doc.getNumberOfPages();
  for (let p = 2; p <= pages; p++) {
    doc.setPage(p);
    stroke(C.line);
    doc.setLineWidth(0.6);
    doc.line(M, H - 44, W - M, H - 44);
    font(8);
    ink(C.muted);
    doc.text(safe(d.address || "Inspection report"), M, H - 36, {
      baseline: "top",
    });
    const pageLabel = `Page ${p} of ${pages}`;
    doc.text(
      safe(
        request.report_number
          ? `${request.report_number} · ${pageLabel}`
          : pageLabel,
      ),
      W - M,
      H - 36,
      {
        baseline: "top",
        align: "right",
      },
    );
    doc.text("Prepared with NiDel Inspect", W / 2, H - 36, {
      baseline: "top",
      align: "center",
    });
  }
  return doc.output("arraybuffer");
}

export async function buildReportPdf({
  request,
  draft,
  inspector,
  loadMedia,
  onPhase = () => {},
}) {
  const photos = photosOf(draft);
  const blobs = photos.length
    ? await loadAll(photos, loadMedia, onPhase)
    : new Map();
  for (const level of LEVELS) {
    onPhase(
      level === LEVELS[0]
        ? "Creating the PDF…"
        : "Making the PDF smaller to fit the 10 MB limit…",
    );
    const images = await prepare(blobs, level);
    const bytes = renderReport({ request, draft, inspector, images });
    if (bytes.byteLength <= MAX_BYTES || level === LEVELS.at(-1)) {
      if (bytes.byteLength > 10 * 1024 * 1024)
        throw Error(
          "The report is over 10 MB even with smaller photos. Remove some photos and try again.",
        );
      return new File([bytes], reportFileName(request), {
        type: "application/pdf",
      });
    }
  }
}

// Shared with the professional report PDF (professional-pdf.js).
export { MAX_BYTES, LEVELS, safe, photosOf, loadAll, prepare };

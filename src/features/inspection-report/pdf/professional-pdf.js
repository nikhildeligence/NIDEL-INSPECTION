/*
PROFESSIONAL REPORT PDF: built in the browser from the reviewed AI draft, with its
own look (navy and gold), separate from the basic report.
Pages: cover with the house photo (chosen at the top of the report page, otherwise
the first Property overview or Exterior photo); report details and contents; summary of every
finding by priority; how to read the report; one chapter per system (Roof, Exterior,
Structure, Electrical, Plumbing, HVAC, Interior, Attic…) with a table of every item
checked, then numbered findings with their photos; inspection limitations; the
inspector's sign-off. Pages after the cover have a header and footer, and the page
numbers in the contents and the summary are clickable.
The pages are laid out twice: the first pass only finds the page numbers.
Photos come from the inspection, resized for the PDF only (same as the basic report).
*/
import { MiniPdf } from "./minipdf.js";
import {
  MAX_BYTES,
  LEVELS,
  safe,
  photosOf,
  loadAll,
  prepare,
} from "./report-pdf.js";
import {
  formatTime,
  serviceSummary,
} from "../../bookings/model/booking-model.js";
import { valueOf } from "../model/report-model.js";
import { HOUSE_PHOTO, isVideo } from "../model/report-media.js";
import { professionalFileName } from "../model/professional-report.js";

const W = 612,
  H = 792,
  M = 54,
  CW = W - 2 * M,
  TOP = 66,
  BOTTOM = H - 56;
const C = {
  navy: [20, 36, 64],
  navySoft: [44, 66, 104],
  gold: [192, 152, 72],
  ink: [24, 31, 42],
  body: [58, 66, 79],
  muted: [114, 122, 135],
  line: [223, 227, 234],
  panel: [245, 247, 250],
  white: [255, 255, 255],
  onNavy: [201, 211, 227],
  onNavyMuted: [143, 160, 187],
};
// The priority the inspector approved for each finding.
const PRIORITY = {
  safety: {
    label: "Safety concern",
    group: "Safety concerns",
    color: [185, 28, 28],
    bg: [254, 235, 235],
    meaning: "A risk to people. Deal with it straight away.",
  },
  repair: {
    label: "Repair needed",
    group: "Repairs needed",
    color: [190, 96, 8],
    bg: [255, 242, 224],
    meaning: "Not working as intended. Repair or replace soon.",
  },
  maintenance: {
    label: "Maintenance",
    group: "Maintenance",
    color: [30, 94, 170],
    bg: [231, 240, 252],
    meaning: "Routine upkeep to prevent bigger problems.",
  },
  monitor: {
    label: "Monitor",
    group: "Monitor",
    color: [86, 96, 112],
    bg: [237, 240, 244],
    meaning: "No action now. Keep an eye on it.",
  },
};
const PRIORITY_ORDER = ["safety", "repair", "maintenance", "monitor"];
const SUMMARY_KEYS = {
  safety: "safety",
  repair: "repairs",
  maintenance: "maintenance",
  monitor: "monitor",
};
// The inspector's rating of each item, in professional wording.
const CONDITION = {
  pass: {
    label: "Satisfactory",
    color: [21, 122, 70],
    bg: [228, 244, 235],
    meaning:
      "Working as intended at the time of the inspection; normal maintenance only.",
  },
  marginal: {
    label: "Marginal",
    color: [156, 106, 0],
    bg: [252, 244, 218],
    meaning:
      "Working, but worn, ageing or needing maintenance or minor repair.",
  },
  defective: {
    label: "Defective",
    color: [185, 28, 28],
    bg: [254, 235, 235],
    meaning:
      "Not working as intended, damaged or unsafe; repair or replacement is needed.",
  },
  not_inspected: {
    label: "Not inspected",
    color: [96, 104, 118],
    bg: [237, 240, 244],
    meaning: "Could not be inspected; the reason is given in the report.",
  },
};
const NO_RATING = {
  label: "Not rated",
  color: [96, 104, 118],
  bg: [237, 240, 244],
};
// Chapter order used by most inspection reports. Other systems go before Specialist services.
const ORDER = [
  "roof",
  "exterior",
  "structure",
  "electrical",
  "plumbing",
  "hvac",
  "interior",
  "attic",
  "safety",
  "specialist",
];
const DISCLAIMER =
  "This report describes the visible condition of the readily accessible parts of the property on the inspection date, based on a non-invasive visual inspection. It is not a guarantee, warranty or insurance policy, and it does not cover hidden or inaccessible areas. Contact your inspector with any questions about this report.";

// Group the reviewed sections into numbered chapters (1, 2, 3…) and items (2.1, 2.2…).
export function professionalChapters(pro, draft) {
  const categoryOf = new Map();
  for (const c of draft?.categories || [])
    for (const s of c.sections) categoryOf.set(s.id, c.id);
  const list = [];
  for (const s of pro?.sections || []) {
    const id =
      categoryOf.get(s.id) || String(s.id || "").split(".")[0] || s.category;
    let chapter = list.find((c) => c.id === id);
    if (!chapter) list.push((chapter = { id, title: s.category, items: [] }));
    chapter.items.push(s);
  }
  const rank = (id) => {
    const i = ORDER.indexOf(id);
    return i < 0 ? ORDER.length - 1.5 : i;
  };
  return list
    .map((c, i) => ({ ...c, at: i }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.at - b.at)
    .map((c, i) => ({
      id: c.id,
      title: c.title,
      number: i + 1,
      items: c.items.map((s, j) => ({ ...s, ref: `${i + 1}.${j + 1}` })),
    }));
}

export function renderProfessional({
  request,
  pro,
  draft = null,
  images = new Map(),
  issuedAt = new Date(),
}) {
  const input = {
    request,
    pro,
    draft,
    images,
    issuedAt,
    chapters: professionalChapters(pro, draft),
  };
  const first = layout(input);
  return layout({ ...input, known: first.anchors }).doc.output("arraybuffer");
}

// The notes column of a chapter table: the reason for items not inspected, otherwise
// the reviewed description of the item.
const notesOf = (s) =>
  s.rating === "not_inspected" ? reasonOf(s) : s.description || "";
const reasonOf = (s) =>
  String(s.limitations || s.description || "Not inspected.").replace(
    /^Not inspected:\s*/i,
    "",
  );

function layout({
  request,
  pro,
  draft,
  images,
  issuedAt,
  chapters,
  known = new Map(),
}) {
  const doc = new MiniPdf();
  const anchors = new Map();
  const d = request.details || {};
  const who = pro.header?.inspector || {};
  const licence = who.licence || {};
  const insurance = who.insurance || {};
  const number = request.report_number || pro.reportNumber || "";
  const inspectorName = who.name || request.inspector_name || "";
  const items = chapters.flatMap((c) => c.items);
  const refOf = new Map(items.map((s) => [s.id, s.ref]));
  let y = 0;

  // ---------- Drawing helpers ----------
  const fill = (rgb) => doc.setFillColor(...rgb);
  const stroke = (rgb) => doc.setDrawColor(...rgb);
  const ink = (rgb) => doc.setTextColor(...rgb);
  const font = (size, style = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
  };
  const write = (value, x, top, opts = {}) =>
    doc.text(safe(value), x, top, { baseline: "top", ...opts });
  const wrap = (value, size, style, width) => {
    font(size, style);
    return String(value ?? "").trim()
      ? doc.splitTextToSize(safe(value), width)
      : [];
  };
  const newPage = () => {
    doc.addPage();
    y = TOP;
  };
  const room = (height) => {
    if (y + height > BOTTOM) newPage();
  };
  const mark = (key) =>
    anchors.set(key, {
      page: doc.getNumberOfPages(),
      top: Math.max(0, y - 14),
    });
  const pageOf = (key) => known.get(key)?.page;
  const linkTo = (key, x, top, w, h) => {
    const at = known.get(key);
    if (at) doc.link(x, top, w, h, { pageNumber: at.page, top: at.top });
  };
  // Lines of text at y, moving to a new page when needed.
  const paragraph = (
    value,
    {
      size = 10,
      style = "normal",
      color = C.body,
      x = M,
      width = CW,
      lh = 1.45,
    } = {},
  ) => {
    for (const line of wrap(value, size, style, width)) {
      room(size * lh);
      font(size, style);
      ink(color);
      doc.text(line, x, y, { baseline: "top" });
      y += size * lh;
    }
  };
  const kicker = (text, x = M, top = y, color = C.muted, size = 7.5) => {
    font(size, "bold");
    ink(color);
    write(String(text).toUpperCase(), x, top, { charSpace: 1.1 });
  };
  // The first lines of a text that fit a width, ending in "…" when it was cut.
  const fitLines = (value, size, style, width, max = 1) => {
    const lines = wrap(value, size, style, width);
    if (lines.length <= max) return lines;
    if (max < 1) return [];
    let last = lines[max - 1];
    while (last.length > 1 && doc.getTextWidth(last + "…") > width)
      last = last.slice(0, -1);
    return [...lines.slice(0, max - 1), last.trimEnd() + "…"];
  };
  // Letter-spaced capitals cut to a width (with "…" when too long).
  const fitSpaced = (text, size, spacing, width) => {
    font(size, "bold");
    let shown = safe(String(text).toUpperCase());
    const wide = (t) =>
      doc.getTextWidth(t) + spacing * Math.max(0, t.length - 1);
    if (wide(shown) <= width) return shown;
    while (shown.length > 1 && wide(shown + "…") > width)
      shown = shown.slice(0, -1).trimEnd();
    return shown + "…";
  };
  const chip = ({ label, color, bg }, x, top, align = "left") => {
    font(7.5, "bold");
    const w = doc.getTextWidth(safe(label)) + 14;
    const left = align === "right" ? x - w : x;
    fill(bg);
    doc.roundedRect(left, top, w, 15, 7.5, 7.5, "F");
    ink(color);
    write(label, left + 7, top + 4);
    return w;
  };
  const dot = (rgb, x, top, size = 7) => {
    fill(rgb);
    doc.roundedRect(x, top, size, size, size / 2, size / 2, "F");
  };
  const pageTitle = (small, title) => {
    kicker(small, M, y, C.gold, 8);
    y += 15;
    for (const line of wrap(title, 22, "bold", CW)) {
      ink(C.ink);
      write(line, M, y);
      y += 27;
    }
    y += 6;
    fill(C.gold);
    doc.rect(M, y, 34, 2, "F");
    y += 20;
  };
  const subheading = (text) => {
    room(44);
    font(12.5, "bold");
    ink(C.ink);
    write(text, M, y);
    y += 21;
  };
  // A photo cropped to fill a box (4:3 unless a height is given), with rounded corners.
  const photo = (m, x, top, w, h = w * 0.75) => {
    const img = images.get(m.path);
    const scale = Math.max(w / img.w, h / img.h);
    const iw = img.w * scale,
      ih = img.h * scale;
    doc.clip(x, top, w, h, 4);
    doc.addImage(
      img.data,
      "JPEG",
      x + (w - iw) / 2,
      top + (h - ih) / 2,
      iw,
      ih,
      m.path,
      "FAST",
    );
    doc.unclip();
  };
  const photosFor = (id) =>
    draft
      ? (valueOf(draft, id).media || []).filter(
          (m) => !isVideo(m) && images.has(m.path),
        )
      : [];
  const conditionOf = (s) => CONDITION[s.rating] || NO_RATING;
  const priorityOf = (f) => PRIORITY[f?.priority] || PRIORITY.maintenance;
  const date = (value) => formatTime(value, request.timezone);
  const place = [d.city, d.province, d.postal].filter(Boolean).join(", ");
  const fullAddress = [d.address, place].filter(Boolean).join(", ");
  const licenceText = [licence.status, licence.number, licence.issuer]
    .filter(Boolean)
    .join(" · ");
  const area = d.area ? `${d.area} ${d.unit || ""}`.trim() : "";
  const countsOf = (list) => {
    const counts = { safety: 0, repair: 0, maintenance: 0, monitor: 0 };
    for (const s of list)
      for (const f of s.findings || [])
        counts[PRIORITY[f.priority] ? f.priority : "maintenance"]++;
    return counts;
  };

  // Table cells: text measured and drawn the same way. A row taller than a page
  // (only with extremely long text) is cut at the page end, marked with "…".
  let cellBottom = Infinity;
  const cellHeight = (value, size, style, width, lh = 1.4) =>
    wrap(value, size, style, width).length * size * lh;
  const cellText = (value, size, style, color, width, x, top, lh = 1.4) => {
    const all = wrap(value, size, style, width);
    const fits = Math.max(
      0,
      Math.floor((cellBottom - top) / (size * lh) + 0.01),
    );
    const lines =
      all.length > fits ? fitLines(value, size, style, width, fits) : all;
    font(size, style);
    ink(color);
    lines.forEach((line, i) =>
      doc.text(line, x, top + i * size * lh, { baseline: "top" }),
    );
    return lines.length * size * lh;
  };
  // A table: a header row, then rows that move to the next page whole (header repeated).
  const tallest = BOTTOM - TOP - 20;
  const rowHeight = (columns, row) =>
    Math.min(
      tallest,
      Math.max(12, ...columns.map((col) => col.measure(row, col.width - 16))) +
        16,
    );
  // Room for a heading of the given height, the table header and the first row.
  const roomForTable = (columns, rows, lead = 0) =>
    room(lead + 20 + (rows.length ? rowHeight(columns, rows[0]) : 0));
  const table = (columns, rows) => {
    const header = () => {
      fill(C.panel);
      doc.rect(M, y, CW, 20, "F");
      let x = M;
      for (const col of columns) {
        if (col.align === "right") {
          font(6.8, "bold");
          const title = col.title.toUpperCase();
          const w =
            doc.getTextWidth(title) + 1.1 * Math.max(0, title.length - 1);
          kicker(title, x + col.width - 8 - w, y + 7, C.muted, 6.8);
        } else kicker(col.title, x + 8, y + 7, C.muted, 6.8);
        x += col.width;
      }
      y += 20;
    };
    roomForTable(columns, rows);
    header();
    for (const row of rows) {
      const height = rowHeight(columns, row);
      if (y + height > BOTTOM) {
        newPage();
        header();
      }
      let x = M;
      cellBottom = y + height - 8;
      for (const col of columns) {
        col.draw(row, x + 8, y + 8, col.width - 16);
        x += col.width;
      }
      cellBottom = Infinity;
      y += height;
      stroke(C.line);
      doc.setLineWidth(0.6);
      doc.line(M, y, W - M, y);
    }
  };
  const refColumn = (color = () => C.navy, onDraw = () => {}) => ({
    title: "Ref",
    width: 40,
    measure: () => 12,
    draw: (row, x, top) => {
      onDraw(row);
      font(9.5, "bold");
      ink(color(row));
      write(row.ref || refOf.get(row.sectionId) || "", x, top + 0.5);
    },
  });
  const itemColumn = (
    width,
    title = (r) => r.title,
    sub = (r) => r.category,
  ) => ({
    title: "Item",
    width,
    measure: (r, w) =>
      cellHeight(title(r), 9.5, "bold", w) +
      cellHeight(sub(r), 8.5, "normal", w),
    draw: (r, x, top, w) => {
      const h = cellText(title(r), 9.5, "bold", C.ink, w, x, top);
      cellText(sub(r), 8.5, "normal", C.muted, w, x, top + h);
    },
  });
  const textColumn = (title, width, text, size = 9.5) => ({
    title,
    width,
    measure: (r, w) => cellHeight(text(r), size, "normal", w),
    draw: (r, x, top, w) =>
      cellText(text(r), size, "normal", C.body, w, x, top),
  });
  // Label/value pairs in two columns on a light panel.
  const infoPanel = (rows) => {
    const colW = (CW - 40) / 2;
    const pairs = [];
    for (let i = 0; i < rows.length; i += 2) pairs.push(rows.slice(i, i + 2));
    const heights = pairs.map(
      (pair) =>
        Math.max(
          ...pair.map(([, value]) => cellHeight(value, 10, "bold", colW, 1.35)),
        ) + 26,
    );
    const total = heights.reduce((a, b) => a + b, 0) + 14;
    room(total);
    fill(C.panel);
    doc.roundedRect(M, y, CW, total, 8, 8, "F");
    y += 14;
    pairs.forEach((pair, r) => {
      pair.forEach(([name, value], c) => {
        const x = M + 16 + c * (colW + 8);
        kicker(name, x, y, C.muted, 6.8);
        cellText(value, 10, "bold", C.ink, colW, x, y + 11, 1.35);
      });
      y += heights[r];
    });
  };
  // Photos three to a row, each with a short caption.
  const gallery = (list, captionOf) => {
    const gap = 12,
      w = (CW - 2 * gap) / 3,
      h = w * 0.75;
    for (let i = 0; i < list.length; i += 3) {
      const row = list.slice(i, i + 3).map((m) => ({
        m,
        caption: wrap(captionOf(m), 8, "normal", w).slice(0, 3),
      }));
      const rowH =
        h + Math.max(...row.map((r) => r.caption.length)) * 10.5 + 16;
      room(rowH);
      row.forEach(({ m, caption }, j) => {
        const x = M + j * (w + gap);
        photo(m, x, y, w, h);
        font(8);
        ink(C.muted);
        caption.forEach((line, k) =>
          doc.text(line, x, y + h + 6 + k * 10.5, { baseline: "top" }),
        );
      });
      y += rowH;
    }
  };

  // ---------- Cover ----------
  // Cover: the house photo chosen at the top of the report page, otherwise the
  // first Property overview photo, otherwise the first Exterior photo.
  const coverPhoto = (() => {
    const first =
      photosFor(HOUSE_PHOTO).at(-1) || photosFor("exterior.overview")[0];
    if (first) return first;
    const exterior = chapters.find((c) => c.id === "exterior");
    for (const s of exterior?.items || []) {
      const found = photosFor(s.id)[0];
      if (found) return found;
    }
    return null;
  })();
  const bandTop = 440;
  if (coverPhoto) {
    const img = images.get(coverPhoto.path);
    const scale = Math.max(W / img.w, bandTop / img.h);
    doc.clip(0, 0, W, bandTop);
    doc.addImage(
      img.data,
      "JPEG",
      (W - img.w * scale) / 2,
      (bandTop - img.h * scale) / 2,
      img.w * scale,
      img.h * scale,
      coverPhoto.path,
      "FAST",
    );
    doc.unclip();
  } else {
    // No photo: a plain navy cover with soft circles.
    fill(C.navySoft);
    doc.rect(0, 0, W, bandTop, "F");
    fill([36, 56, 92]);
    for (let i = 0; i < 4; i++)
      doc.roundedRect(W - 300 + i * 60, -80 + i * 90, 280, 280, 140, 140, "F");
  }
  const brand = who.company || inspectorName || "NiDel Inspect";
  const badge = fitSpaced(brand, 8, 1.4, CW - 28);
  const brandWidth =
    doc.getTextWidth(badge) + 1.4 * Math.max(0, badge.length - 1) + 28;
  fill(C.white);
  doc.roundedRect(M, 34, brandWidth, 26, 4, 4, "F");
  ink(C.navy);
  write(badge, M + 14, 43, { charSpace: 1.4 });

  fill(C.navy);
  doc.rect(0, bandTop, W, H - bandTop, "F");
  fill(C.gold);
  doc.rect(0, bandTop, W, 4, "F");
  y = bandTop + 34;
  kicker("Property inspection report", M, y, C.gold, 8.5);
  y += 20;
  for (const line of fitLines(d.address || "Property", 28, "bold", CW, 2)) {
    ink(C.white);
    write(line, M, y);
    y += 32;
  }
  if (place) {
    font(12);
    ink(C.onNavy);
    write(place, M, y + 2);
    y += 22;
  }
  y += 22;
  const coverFacts = [
    ["Prepared for", request.client_name, ""],
    ["Prepared by", inspectorName, who.company],
    [
      "Inspection date",
      date(request.started_at || request.starts_at),
      [d.propertyType, area].filter(Boolean).join(" · "),
    ],
    ["Report no.", number, ""],
  ];
  coverFacts.forEach(([name, value, sub], i) => {
    const x = M + (i % 2) * (CW / 2);
    const top = y + Math.floor(i / 2) * 54;
    kicker(name, x, top, C.onNavyMuted, 7);
    const shown = fitLines(value || "—", 12, "bold", CW / 2 - 16)[0];
    ink(C.white);
    write(shown, x, top + 13);
    if (sub) {
      const line = fitLines(sub, 9.5, "normal", CW / 2 - 16)[0];
      ink(C.onNavy);
      write(line, x, top + 30);
    }
  });
  const services = fitLines(
    serviceSummary(d) || "Home inspection",
    9,
    "normal",
    CW - 170,
  )[0];
  ink(C.onNavy);
  write(services, M, H - 52);
  font(8);
  ink(C.onNavyMuted);
  write("Delivered through NiDel Inspect", W - M, H - 52, { align: "right" });

  // ---------- Report details and contents ----------
  newPage();
  mark("details");
  pageTitle("Report details", "Inspection information");
  infoPanel(
    [
      ["Client", request.client_name],
      ["Property", fullAddress],
      ["Property type", [d.propertyType, area].filter(Boolean).join(" · ")],
      ["Services", serviceSummary(d)],
      ["Inspection date", date(request.started_at || request.starts_at)],
      ["Report issued", date(issuedAt)],
      ["Inspector", inspectorName],
      ["Company", who.company],
      ["Licence", licenceText],
      ["Contact", [who.phone, who.website].filter(Boolean).join(" · ")],
    ].filter(([, value]) => value),
  );
  y += 26;
  room(44 + 22 * 3);
  // What the coloured numbers in the contents mean, beside the heading.
  let lx = W - M;
  for (const key of [...PRIORITY_ORDER].reverse()) {
    font(7.5);
    const w = doc.getTextWidth(PRIORITY[key].label);
    ink(C.muted);
    write(PRIORITY[key].label, lx - w, y + 5);
    dot(PRIORITY[key].color, lx - w - 9, y + 6.5, 5.5);
    lx -= w + 22;
  }
  font(7.5);
  ink(C.muted);
  write("Findings:", lx + 6, y + 5, { align: "right" });
  subheading("Contents");
  const contents = [
    { label: "Summary of findings", key: "summary" },
    { label: "How to read this report", key: "about" },
    ...chapters.map((c) => ({
      number: c.number,
      label: c.title,
      key: "chapter:" + c.id,
      counts: countsOf(c.items),
    })),
    { label: "Inspection limitations", key: "limits" },
    { label: "Inspector's sign-off", key: "signoff" },
  ];
  const slot = (i) => W - M - 40 - (PRIORITY_ORDER.length - i) * 28;
  for (const entry of contents) {
    room(22);
    const top = y;
    const style = entry.number ? "bold" : "normal";
    if (entry.number) {
      font(10.5, "bold");
      ink(C.gold);
      write(String(entry.number), M, top + 4);
    }
    font(10.5, style);
    ink(C.ink);
    write(entry.label, M + 24, top + 4);
    const labelEnd = M + 24 + doc.getTextWidth(safe(entry.label)) + 8;
    // Number of findings of each priority, one fixed column per priority.
    let leadersEnd = W - M - 30;
    if (entry.counts) {
      leadersEnd = slot(0) - 12;
      PRIORITY_ORDER.forEach((key, i) => {
        const n = entry.counts[key];
        if (!n) return;
        dot(PRIORITY[key].color, slot(i), top + 7, 6);
        font(8.5, "bold");
        ink(PRIORITY[key].color);
        write(String(n), slot(i) + 9, top + 5.5);
      });
    }
    font(9);
    const dots = Math.floor((leadersEnd - labelEnd) / doc.getTextWidth(". "));
    if (dots > 2) {
      ink([200, 205, 213]);
      write(". ".repeat(dots).trim(), labelEnd, top + 5);
    }
    font(10.5, "bold");
    ink(C.navy);
    write(String(pageOf(entry.key) || ""), W - M, top + 4, { align: "right" });
    linkTo(entry.key, M, top, CW, 20);
    y += 22;
  }

  // ---------- Summary ----------
  newPage();
  mark("summary");
  pageTitle("Executive summary", "Summary of findings");
  paragraph(pro.summary?.overview, { size: 11, color: C.body, lh: 1.5 });
  y += 16;
  // Each priority's findings, in item-number order (1.1, 1.3, 2.2…).
  const order = new Map(items.map((s, i) => [s.id, i]));
  const groups = PRIORITY_ORDER.map((key) => ({
    key,
    list: [...(pro.summary?.[SUMMARY_KEYS[key]] || [])].sort(
      (a, b) =>
        (order.get(a.sectionId) ?? 1e9) - (order.get(b.sectionId) ?? 1e9),
    ),
  }));
  const tileW = (CW - 3 * 10) / 4;
  room(70);
  groups.forEach(({ key, list }, i) => {
    const p = PRIORITY[key];
    const x = M + i * (tileW + 10);
    fill(C.panel);
    doc.roundedRect(x, y, tileW, 62, 6, 6, "F");
    doc.clip(x, y, tileW, 62, 6);
    fill(p.color);
    doc.rect(x, y, 4, 62, "F");
    doc.unclip();
    font(22, "bold");
    ink(p.color);
    write(String(list.length), x + 16, y + 11);
    font(8.5, "bold");
    ink(C.ink);
    write(p.group, x + 16, y + 40);
  });
  y += 62 + 12;
  const ratings = { pass: 0, marginal: 0, defective: 0, not_inspected: 0 };
  for (const s of items)
    if (ratings[s.rating] !== undefined) ratings[s.rating]++;
  paragraph(
    `${items.length} items were checked: ${ratings.pass} satisfactory, ${ratings.marginal} marginal, ${ratings.defective} defective and ${ratings.not_inspected} not inspected.`,
    { size: 9, color: C.muted },
  );
  y += 14;
  if (!groups.some(({ list }) => list.length))
    paragraph("No defects or maintenance items were recorded.", {
      color: C.muted,
    });
  const pageCol = 44,
    itemCol = 128;
  // The summary keeps each finding short; the full text is in its chapter.
  const brief = (text, max) => {
    const value = String(text || "").trim();
    if (value.length <= max) return value;
    const cut = value.slice(0, max);
    return (
      cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).trimEnd() + "…"
    );
  };
  for (const { key, list } of groups) {
    if (!list.length) continue;
    const p = PRIORITY[key];
    const rows = list.map((r) => ({
      ...r,
      observation: brief(r.observation, 320),
      recommendation: brief(r.recommendation, 220),
    }));
    const columns = [
      refColumn(() => p.color),
      itemColumn(
        itemCol,
        (r) => r.section,
        (r) => r.category,
      ),
      {
        title: "Finding and recommendation",
        width: CW - 40 - itemCol - pageCol,
        measure: (r, w) =>
          cellHeight(r.observation, 9.5, "normal", w) +
          (r.recommendation
            ? 4 + cellHeight(r.recommendation, 9, "italic", w)
            : 0),
        draw: (r, x, top, w) => {
          const h = cellText(r.observation, 9.5, "normal", C.ink, w, x, top);
          if (r.recommendation)
            cellText(r.recommendation, 9, "italic", C.body, w, x, top + h + 4);
        },
      },
      {
        title: "Page",
        width: pageCol,
        align: "right",
        measure: () => 12,
        draw: (r, x, top, w) => {
          const target = "item:" + r.sectionId;
          font(9.5, "bold");
          ink(C.navy);
          write(String(pageOf(target) || ""), x + w, top + 0.5, {
            align: "right",
          });
          linkTo(target, x - 8, top - 8, w + 16, 24);
        },
      },
    ];
    roomForTable(columns, rows, 22);
    dot(p.color, M, y + 3.5, 9);
    font(13, "bold");
    ink(C.ink);
    write(p.group, M + 16, y);
    const after = M + 16 + doc.getTextWidth(safe(p.group)) + 6;
    font(10);
    ink(C.muted);
    write(`(${list.length})`, after, y + 2.5);
    y += 22;
    table(columns, rows);
    y += 24;
  }
  const specialists = pro.summary?.specialists || [];
  if (specialists.length) {
    room(70);
    subheading("Specialists to contact");
    let x = M;
    for (const name of specialists) {
      font(9, "bold");
      const w = Math.min(CW, doc.getTextWidth(safe(name)) + 22);
      if (x + w > W - M) {
        x = M;
        y += 26;
      }
      room(26);
      fill(C.panel);
      doc.roundedRect(x, y, w, 20, 10, 10, "F");
      ink(C.navy);
      write(fitLines(name, 9, "bold", w - 21)[0], x + 11, y + 6);
      x += w + 8;
    }
    y += 30;
  }

  // ---------- How to read this report ----------
  newPage();
  mark("about");
  pageTitle("Before you read", "How to read this report");
  if (pro.about?.scope) {
    subheading("What this inspection covers");
    paragraph(pro.about.scope, { size: 10.5 });
  }
  if (pro.about?.standard) {
    y += 6;
    paragraph(pro.about.standard, { size: 10.5 });
  }
  const legend = (title, entries) => {
    y += 18;
    subheading(title);
    for (const e of entries) {
      const lines = wrap(e.meaning, 10, "normal", CW - 118);
      const h = Math.max(24, lines.length * 14 + 10);
      room(h);
      chip(e, M, y);
      font(10);
      ink(C.body);
      lines.forEach((line, i) =>
        doc.text(line, M + 118, y + 2 + i * 14, { baseline: "top" }),
      );
      y += h;
    }
  };
  legend(
    "Condition of each item",
    ["pass", "marginal", "defective", "not_inspected"].map((k) => CONDITION[k]),
  );
  legend(
    "Priority of each finding",
    PRIORITY_ORDER.map((k) => PRIORITY[k]),
  );
  y += 18;
  subheading("Item numbers");
  paragraph(
    "Each system has a number, and so does each item in it: 2.3 is the third item in system 2. The summary lists every finding with its item number and page, and the page numbers are clickable.",
    { size: 10.5 },
  );

  // ---------- One chapter per system ----------
  // A finding card: priority, what was seen, why it matters, what to do, and the
  // item's first photos beside the text. Measured first so it never splits.
  const measureCard = (f, side, limitation) => {
    const pad = 14,
      photoW = side.length ? 170 : 0;
    const tw = CW - 4 - 2 * pad - photoW - (side.length ? 16 : 0);
    const parts = [
      { text: f.observation, size: 10.5, style: "bold", color: C.ink, lh: 1.4 },
      f.implication && { label: "Why it matters", text: f.implication },
      f.recommendation && { label: "Recommendation", text: f.recommendation },
      limitation && {
        label: "Limitation",
        text: limitation,
        size: 9,
        color: C.muted,
      },
    ]
      .filter(Boolean)
      .map((part) => {
        const size = part.size || 9.5,
          style = part.style || "normal";
        return {
          color: C.body,
          lh: 1.45,
          ...part,
          size,
          style,
          lines: wrap(part.text, size, style, tw),
        };
      });
    const textH = parts.reduce(
      (sum, part) =>
        sum + (part.label ? 18 : 6) + part.lines.length * part.size * part.lh,
      22,
    );
    const captions = side.map((m) =>
      wrap(m.caption, 8, "normal", photoW).slice(0, 2),
    );
    const photoH = side.reduce(
      (sum, m, i) =>
        sum + photoW * 0.75 + 4 + captions[i].length * 10 + (i ? 10 : 0),
      0,
    );
    return {
      f,
      side,
      parts,
      captions,
      pad,
      photoW,
      tw,
      height: Math.max(textH, photoH) + 2 * pad - 4,
    };
  };
  const drawCard = (card) => {
    const { f, side, parts, captions, pad, photoW, tw, height } = card;
    const p = priorityOf(f);
    if (height > BOTTOM - TOP) {
      // Too long for one page: plain text, then the photos.
      room(40);
      chip(p, M, y);
      y += 22;
      for (const part of parts) {
        if (part.label) {
          room(30);
          kicker(part.label, M, y, C.muted, 6.8);
          y += 12;
        }
        paragraph(part.text, {
          size: part.size,
          style: part.style,
          color: part.color,
          lh: part.lh,
        });
        y += 6;
      }
      if (side.length) gallery(side, (m) => m.caption || "");
      y += 10;
      return;
    }
    room(height);
    const top = y,
      tx = M + 4 + pad;
    fill(C.white);
    stroke(C.line);
    doc.setLineWidth(0.8);
    doc.roundedRect(M, top, CW, height, 6, 6, "FD");
    doc.clip(M, top, CW, height, 6);
    fill(p.color);
    doc.rect(M, top, 4, height, "F");
    doc.unclip();
    let ty = top + pad;
    const chipW = chip(p, tx, ty);
    if (f.specialist) {
      const line = fitLines(
        "Specialist: " + f.specialist,
        8.5,
        "normal",
        tw - chipW - 10,
      )[0];
      ink(C.muted);
      write(line, tx + chipW + 10, ty + 3.5);
    }
    ty += 22;
    for (const part of parts) {
      if (part.label) {
        ty += 6;
        kicker(part.label, tx, ty, C.muted, 6.8);
        ty += 12;
      } else ty += 6;
      font(part.size, part.style);
      ink(part.color);
      for (const line of part.lines) {
        doc.text(line, tx, ty, { baseline: "top" });
        ty += part.size * part.lh;
      }
    }
    let py = top + pad;
    const px = M + CW - pad - photoW;
    side.forEach((m, i) => {
      if (i) py += 10;
      photo(m, px, py, photoW);
      py += photoW * 0.75 + 4;
      font(8);
      ink(C.muted);
      for (const line of captions[i]) {
        doc.text(line, px, py, { baseline: "top" });
        py += 10;
      }
    });
    y = top + height + 10;
  };

  let firstChapter = true;
  for (const chapter of chapters) {
    // The first chapter starts a page; later ones follow on when there is room.
    if (firstChapter || y + 64 + 36 + 20 + 90 > BOTTOM) newPage();
    else y += 30;
    firstChapter = false;
    mark("chapter:" + chapter.id);
    const top = y;
    fill(C.navy);
    doc.roundedRect(M, top, CW, 64, 6, 6, "F");
    font(26, "bold");
    ink(C.gold);
    write(String(chapter.number), M + 20, top + 18);
    const title = fitLines(chapter.title, 19, "bold", CW - 250)[0];
    ink(C.white);
    write(title, M + 62, top + 15);
    const findings = chapter.items.reduce(
      (n, s) => n + (s.findings?.length || 0),
      0,
    );
    font(9);
    ink(C.onNavy);
    write(
      `${chapter.items.length} item${chapter.items.length === 1 ? "" : "s"} checked · ${findings ? findings + " finding" + (findings === 1 ? "" : "s") : "no findings"}`,
      M + 62,
      top + 40,
    );
    let right = W - M - 18;
    const counts = countsOf(chapter.items);
    for (const k of [...PRIORITY_ORDER].reverse()) {
      if (!counts[k]) continue;
      const label = `${counts[k]} ${PRIORITY[k].label.toLowerCase()}`;
      font(8, "bold");
      const w = doc.getTextWidth(safe(label)) + 14;
      fill(PRIORITY[k].bg);
      doc.roundedRect(right - w, top + 24, w, 16, 8, 8, "F");
      ink(PRIORITY[k].color);
      write(label, right - w + 7, top + 28.5);
      right -= w + 6;
    }
    y = top + 64 + 22;

    kicker("Items checked");
    y += 14;
    table(
      [
        refColumn(undefined, (s) => mark("row:" + s.id)),
        {
          title: "Item",
          width: 136,
          measure: (s, w) => cellHeight(s.title, 10, "bold", w),
          draw: (s, x, t, w) => cellText(s.title, 10, "bold", C.ink, w, x, t),
        },
        {
          title: "Condition",
          width: 96,
          measure: () => 13,
          draw: (s, x, t) => chip(conditionOf(s), x, t - 2),
        },
        textColumn("Notes", CW - 40 - 136 - 96, notesOf),
      ],
      chapter.items,
    );

    // Photos of items without findings, right under the table they belong to.
    const others = chapter.items
      .filter((s) => !s.findings?.length)
      .flatMap((s) => photosFor(s.id).map((m) => ({ ...m, item: s })));
    if (others.length) {
      y += 18;
      room(21 + 150);
      subheading("Photos");
      gallery(others, (m) =>
        [`${m.item.ref} ${m.item.title}`, m.caption]
          .filter(Boolean)
          .join(" · "),
      );
    }
    const withFindings = chapter.items.filter((s) => s.findings?.length);
    withFindings.forEach((s, n) => {
      const photos = photosFor(s.id);
      const cards = s.findings.map((f, i) =>
        measureCard(
          f,
          i === 0 ? photos.slice(0, 2) : [],
          i === s.findings.length - 1 ? s.limitations : "",
        ),
      );
      const name = wrap(s.title, 12.5, "bold", CW - 150);
      const head = name.length * 16 + 8;
      // Keep the item heading with its first card (and "Findings" with the first item).
      const first = Math.min(cards[0].height, BOTTOM - TOP - head - 40);
      if (n === 0) {
        y += 24;
        room(21 + head + first);
        subheading("Findings");
      } else room(head + first);
      mark("item:" + s.id);
      font(12.5, "bold");
      ink(C.navy);
      write(s.ref, M, y);
      ink(C.ink);
      name.forEach((line, i) => write(line, M + 36, y + i * 16));
      chip(conditionOf(s), W - M, y, "right");
      y += head;
      cards.forEach(drawCard);
      if (photos.length > 2)
        gallery(photos.slice(2), (m) => m.caption || `${s.ref} ${s.title}`);
      y += 12;
    });
  }

  // ---------- Limitations ----------
  newPage();
  mark("limits");
  pageTitle("Scope and limits", "Inspection limitations");
  paragraph(pro.about?.scope, { size: 10.5 });
  const skipped = items.filter((s) => s.rating === "not_inspected");
  const limited = items.filter(
    (s) => s.rating !== "not_inspected" && String(s.limitations || "").trim(),
  );
  const limitTable = (list, title, column, text) => {
    y += 18;
    subheading(title);
    table(
      [refColumn(), itemColumn(150), textColumn(column, CW - 190, text)],
      list,
    );
  };
  if (skipped.length)
    limitTable(skipped, "Items not inspected", "Reason", reasonOf);
  if (limited.length)
    limitTable(
      limited,
      "Other limitations noted",
      "Limitation",
      (s) => s.limitations,
    );
  if (!skipped.length && !limited.length) {
    y += 10;
    paragraph(
      "Every item listed in this report was inspected, and no other limitations were noted.",
      { size: 10.5 },
    );
  }

  // ---------- Sign-off ----------
  y += 30;
  if (y + 340 > BOTTOM) newPage();
  mark("signoff");
  pageTitle("Acknowledgement", "Inspector's sign-off");
  paragraph(
    `This report was prepared by ${inspectorName || "the inspector"}${who.company ? " of " + who.company : ""}, who reviewed and approved its contents before it was issued${request.client_name ? " to " + request.client_name : ""}.`,
    { size: 10.5 },
  );
  y += 14;
  infoPanel(
    [
      ["Inspector", inspectorName],
      ["Company", who.company],
      ["Licence", licenceText],
      ["Business licence", who.businessLicence],
      [
        "Insurance",
        [insurance.status, insurance.insurer].filter(Boolean).join(" · "),
      ],
      ["Radon certification", who.radonCertification],
      ["Phone", who.phone],
      ["Website", who.website],
      ["Report no.", number],
      ["Issued", date(issuedAt)],
    ].filter(([, value]) => value),
  );
  y += 44;
  room(70);
  stroke(C.ink);
  doc.setLineWidth(0.8);
  const half = (CW - 40) / 2;
  doc.line(M, y + 26, M + half, y + 26);
  doc.line(M + half + 40, y + 26, W - M, y + 26);
  font(10.5);
  ink(C.ink);
  write(date(issuedAt), M + half + 40, y + 10);
  font(8.5);
  ink(C.muted);
  write(["Signature", inspectorName].filter(Boolean).join(" · "), M, y + 32);
  write("Date", M + half + 40, y + 32);
  y += 64;
  const disclaimer = wrap(DISCLAIMER, 8.5, "normal", CW - 32);
  room(disclaimer.length * 12 + 26);
  fill(C.panel);
  doc.roundedRect(M, y, CW, disclaimer.length * 12 + 24, 6, 6, "F");
  font(8.5);
  ink(C.muted);
  disclaimer.forEach((line, i) =>
    doc.text(line, M + 16, y + 12 + i * 12, { baseline: "top" }),
  );

  // ---------- Header and footer on every page after the cover ----------
  const pages = doc.getNumberOfPages();
  const running = fitLines(
    ["Property inspection report", d.address].filter(Boolean).join(" · "),
    8,
    "normal",
    CW - 220,
  )[0];
  for (let p = 2; p <= pages; p++) {
    doc.setPage(p);
    fill(C.navy);
    doc.rect(0, 0, W, 5, "F");
    kicker(fitSpaced(brand, 7, 1.1, 200), M, 24, C.navy, 7);
    font(8);
    ink(C.muted);
    write(running, W - M, 24, { align: "right" });
    stroke(C.line);
    doc.setLineWidth(0.6);
    doc.line(M, 40, W - M, 40);
    doc.line(M, H - 44, W - M, H - 44);
    font(7.5);
    ink(C.muted);
    write(number ? `Report ${number}` : "Inspection report", M, H - 34);
    write("Delivered through NiDel Inspect", W / 2, H - 34, {
      align: "center",
    });
    font(7.5, "bold");
    ink(C.navy);
    write(`Page ${p} of ${pages}`, W - M, H - 34, { align: "right" });
  }
  doc.setProperties({
    title: ["Property inspection report", d.address, number]
      .filter(Boolean)
      .join(" · "),
    author: [inspectorName, who.company].filter(Boolean).join(", "),
    creator: "NiDel Inspect",
  });
  return { doc, anchors };
}

export async function buildProfessionalPdf({
  request,
  pro,
  draft,
  loadMedia,
  onPhase = () => {},
}) {
  // Every section photo, plus the house photo for the cover.
  const photos = draft
    ? [
        ...photosOf(draft),
        ...(valueOf(draft, HOUSE_PHOTO).media || []).filter((m) => !isVideo(m)),
      ]
    : [];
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
    const bytes = renderProfessional({ request, pro, draft, images });
    if (bytes.byteLength <= MAX_BYTES || level === LEVELS.at(-1)) {
      if (bytes.byteLength > 10 * 1024 * 1024)
        throw Error(
          "The report is over 10 MB even with smaller photos. Remove some photos and try again.",
        );
      return new File([bytes], professionalFileName(request), {
        type: "application/pdf",
      });
    }
  }
}

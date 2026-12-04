/*
SMALL PDF WRITER for inspection reports, built into the app so no extra package
needs installing. It covers what the report uses: Helvetica text (regular, bold,
italic) with word wrapping, filled and outlined shapes, lines, and JPEG photos.
Positions are in points from the top-left of a US Letter page (612 × 792), and
the method names match jsPDF's so the report layout code reads the same.
Text uses the PDF standard fonts, which cover Western European characters.
*/

// Character widths (thousandths of the font size) for codes 32–255, from the
// Adobe Helvetica font metrics. Italic uses the regular widths.
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584,
  584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278,
  278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222,
  500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500,
  500, 334, 260, 334, 584, 761, 556, 0, 222, 556, 333, 1000, 556, 556, 333,
  1000, 667, 333, 1000, 0, 611, 0, 0, 222, 222, 333, 333, 350, 556, 1000, 333,
  1000, 500, 333, 944, 0, 500, 667, 278, 333, 556, 556, 556, 556, 260, 556, 333,
  737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278,
  333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000,
  722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778,
  778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556,
  556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556,
  556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
];
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584,
  584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333,
  278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278,
  556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556,
  500, 389, 280, 389, 584, 761, 556, 0, 278, 556, 500, 1000, 556, 556, 333,
  1000, 667, 333, 1000, 0, 611, 0, 0, 278, 278, 500, 500, 350, 556, 1000, 333,
  1000, 556, 333, 944, 0, 500, 667, 278, 333, 556, 556, 556, 556, 280, 556, 333,
  737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278,
  333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000,
  722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778,
  778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556,
  556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611,
  611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
];
// Windows-1252 characters in the 128–159 range, in code order (□ = unused).
const CP1252_EXTRA = "€□‚ƒ„…†‡ˆ‰Š‹Œ□Ž□□‘’“”•–—˜™š›œ□žŸ";
const FONT_KEYS = { normal: "F1", bold: "F2", italic: "F3" };
const ascii = (text) => new TextEncoder().encode(text);
const num = (n) => (Math.round(n * 100) / 100).toString();

// Unicode text → Windows-1252 byte codes (unknown characters become "?").
export function encodeText(text) {
  const codes = [];
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    if ((c >= 32 && c < 127) || (c >= 160 && c <= 255)) codes.push(c);
    else {
      const i = CP1252_EXTRA.indexOf(ch);
      codes.push(i >= 0 && ch !== "□" ? 128 + i : 63);
    }
  }
  return codes;
}

function base64Bytes(data) {
  const raw = atob(data.slice(data.indexOf(",") + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

// Read width, height and colour channels from a JPEG's frame header.
export function jpegInfo(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8)
    throw Error("Only JPEG photos can be added to the PDF.");
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = bytes[i + 1];
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    )
      return {
        height: (bytes[i + 5] << 8) | bytes[i + 6],
        width: (bytes[i + 7] << 8) | bytes[i + 8],
        components: bytes[i + 9],
      };
    i += 2 + length;
  }
  throw Error("This photo couldn't be read for the PDF.");
}

export class MiniPdf {
  constructor() {
    this.width = 612;
    this.height = 792;
    this.pages = [[]];
    this.page = 0;
    this.style = "normal";
    this.size = 16;
    this.fillColor = "0 0 0";
    this.strokeColor = "0 0 0";
    this.textColor = "0 0 0";
    this.lineWidth = 1;
    this.images = new Map();
    this.links = [[]];
    this.info = null;
  }
  add(op) {
    this.pages[this.page].push(op);
  }
  addPage() {
    this.pages.push([]);
    this.links.push([]);
    this.page = this.pages.length - 1;
  }
  getNumberOfPages() {
    return this.pages.length;
  }
  setPage(n) {
    this.page = n - 1;
  }
  setFont(_family, style = "normal") {
    this.style = FONT_KEYS[style] ? style : "normal";
  }
  setFontSize(size) {
    this.size = size;
  }
  setTextColor(r, g, b) {
    this.textColor = [r, g, b].map((v) => num(v / 255)).join(" ");
  }
  setFillColor(r, g, b) {
    this.fillColor = [r, g, b].map((v) => num(v / 255)).join(" ");
  }
  setDrawColor(r, g, b) {
    this.strokeColor = [r, g, b].map((v) => num(v / 255)).join(" ");
  }
  setLineWidth(width) {
    this.lineWidth = width;
  }
  getTextWidth(text) {
    const widths = this.style === "bold" ? BOLD : REGULAR;
    return (
      (encodeText(text).reduce((sum, c) => sum + (widths[c - 32] || 0), 0) *
        this.size) /
      1000
    );
  }
  // Wrap text to a width, keeping line breaks; very long words are split.
  splitTextToSize(text, maxWidth) {
    const lines = [];
    for (const paragraph of String(text).split("\n")) {
      let line = "";
      for (const word of paragraph.split(/ +/)) {
        const candidate = line ? line + " " + word : word;
        if (this.getTextWidth(candidate) <= maxWidth) {
          line = candidate;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        let rest = word;
        while (this.getTextWidth(rest) > maxWidth && rest.length > 1) {
          let cut = rest.length - 1;
          while (cut > 1 && this.getTextWidth(rest.slice(0, cut)) > maxWidth)
            cut--;
          lines.push(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        line = rest;
      }
      lines.push(line);
    }
    return lines;
  }
  text(text, x, y, options = {}) {
    const lines = Array.isArray(text) ? text : String(text).split("\n");
    const font = FONT_KEYS[this.style];
    const lineHeight = this.size * 1.15;
    // Optional letter spacing (points between characters), as in jsPDF. It is reset
    // straight after, because PDF keeps it for all later text otherwise.
    const spacing = options.charSpace || 0;
    // Match jsPDF's "top" baseline so layouts line up the same way.
    let base = options.baseline === "top" ? y + this.size * 0.85 : y;
    for (const line of lines) {
      const codes = encodeText(line);
      const width =
        this.getTextWidth(line) + spacing * Math.max(0, codes.length - 1);
      const left =
        options.align === "right"
          ? x - width
          : options.align === "center"
            ? x - width / 2
            : x;
      const hex = codes.map((c) => c.toString(16).padStart(2, "0")).join("");
      this.add(
        `BT /${font} ${num(this.size)} Tf ${spacing ? num(spacing) + " Tc " : ""}${this.textColor} rg 1 0 0 1 ${num(left)} ${num(this.height - base)} Tm <${hex}> Tj ${spacing ? "0 Tc " : ""}ET`,
      );
      base += lineHeight;
    }
  }
  paint(path, style) {
    const op =
      style === "F" ? "f" : style === "FD" || style === "DF" ? "B" : "S";
    this.add(
      `q ${this.fillColor} rg ${this.strokeColor} RG ${num(this.lineWidth)} w ${path} ${op} Q`,
    );
  }
  rect(x, y, w, h, style) {
    this.paint(
      `${num(x)} ${num(this.height - y - h)} ${num(w)} ${num(h)} re`,
      style,
    );
  }
  roundedRect(x, y, w, h, rx, ry, style) {
    const r = Math.min(rx, ry, w / 2, h / 2),
      k = 0.5523 * r;
    const X = (v) => num(v),
      Y = (v) => num(this.height - v);
    const path = [
      `${X(x + r)} ${Y(y)} m`,
      `${X(x + w - r)} ${Y(y)} l`,
      `${X(x + w - r + k)} ${Y(y)} ${X(x + w)} ${Y(y + r - k)} ${X(x + w)} ${Y(y + r)} c`,
      `${X(x + w)} ${Y(y + h - r)} l`,
      `${X(x + w)} ${Y(y + h - r + k)} ${X(x + w - r + k)} ${Y(y + h)} ${X(x + w - r)} ${Y(y + h)} c`,
      `${X(x + r)} ${Y(y + h)} l`,
      `${X(x + r - k)} ${Y(y + h)} ${X(x)} ${Y(y + h - r + k)} ${X(x)} ${Y(y + h - r)} c`,
      `${X(x)} ${Y(y + r)} l`,
      `${X(x)} ${Y(y + r - k)} ${X(x + r - k)} ${Y(y)} ${X(x + r)} ${Y(y)} c h`,
    ].join(" ");
    this.paint(path, style);
  }
  line(x1, y1, x2, y2) {
    this.paint(
      `${num(x1)} ${num(this.height - y1)} m ${num(x2)} ${num(this.height - y2)} l`,
    );
  }
  // Limit what is drawn next to a (rounded) box, until unclip(). Used to crop photos.
  clip(x, y, w, h, r = 0) {
    const X = (v) => num(v),
      Y = (v) => num(this.height - v);
    if (!r) {
      this.add(`q ${X(x)} ${Y(y + h)} ${num(w)} ${num(h)} re W n`);
      return;
    }
    const k = 0.5523 * r;
    this.add(
      [
        "q",
        `${X(x + r)} ${Y(y)} m`,
        `${X(x + w - r)} ${Y(y)} l`,
        `${X(x + w - r + k)} ${Y(y)} ${X(x + w)} ${Y(y + r - k)} ${X(x + w)} ${Y(y + r)} c`,
        `${X(x + w)} ${Y(y + h - r)} l`,
        `${X(x + w)} ${Y(y + h - r + k)} ${X(x + w - r + k)} ${Y(y + h)} ${X(x + w - r)} ${Y(y + h)} c`,
        `${X(x + r)} ${Y(y + h)} l`,
        `${X(x + r - k)} ${Y(y + h)} ${X(x)} ${Y(y + h - r + k)} ${X(x)} ${Y(y + h - r)} c`,
        `${X(x)} ${Y(y + r)} l`,
        `${X(x)} ${Y(y + r - k)} ${X(x + r - k)} ${Y(y)} ${X(x + r)} ${Y(y)} c h W n`,
      ].join(" "),
    );
  }
  unclip() {
    this.add("Q");
  }
  // A clickable area that jumps to another page of this PDF (like jsPDF's link).
  link(x, y, w, h, { pageNumber, top = 0 }) {
    if (pageNumber >= 1)
      this.links[this.page].push({ x, y, w, h, pageNumber, top });
  }
  // Title and author shown by PDF viewers (like jsPDF's setProperties).
  setProperties({ title, subject, author, creator } = {}) {
    this.info = {
      Title: title,
      Subject: subject,
      Author: author,
      Creator: creator,
    };
  }
  // Place a JPEG (data URL or bytes). The same alias reuses the stored image.
  addImage(data, _format, x, y, w, h, alias) {
    const key = alias || data;
    if (!this.images.has(key)) {
      const bytes = typeof data === "string" ? base64Bytes(data) : data;
      this.images.set(key, {
        name: "Im" + (this.images.size + 1),
        bytes,
        ...jpegInfo(bytes),
      });
    }
    const image = this.images.get(key);
    this.add(
      `q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(this.height - y - h)} cm /${image.name} Do Q`,
    );
  }
  output() {
    const chunks = [];
    const offsets = [];
    let size = 0;
    const push = (part) => {
      const bytes = typeof part === "string" ? ascii(part) : part;
      chunks.push(bytes);
      size += bytes.length;
    };
    const object = (id, body, stream) => {
      offsets[id] = size;
      if (stream) {
        push(`${id} 0 obj\n${body}\nstream\n`);
        push(stream);
        push("\nendstream\nendobj\n");
      } else push(`${id} 0 obj\n${body}\nendobj\n`);
    };
    push("%PDF-1.4\n");
    push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    const fonts = {
      F1: "Helvetica",
      F2: "Helvetica-Bold",
      F3: "Helvetica-Oblique",
    };
    let next = 3;
    const fontIds = {};
    for (const [key, name] of Object.entries(fonts)) {
      fontIds[key] = next;
      object(
        next++,
        `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`,
      );
    }
    const imageIds = {};
    for (const image of this.images.values()) {
      imageIds[image.name] = next;
      const space =
        image.components === 1
          ? "/DeviceGray"
          : image.components === 4
            ? "/DeviceCMYK /Decode [1 0 1 0 1 0 1 0]"
            : "/DeviceRGB";
      object(
        next++,
        `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace ${space} /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>`,
        image.bytes,
      );
    }
    const resources =
      `<< /Font << ${Object.entries(fontIds)
        .map(([k, id]) => `/${k} ${id} 0 R`)
        .join(" ")} >>` +
      (Object.keys(imageIds).length
        ? ` /XObject << ${Object.entries(imageIds)
            .map(([k, id]) => `/${k} ${id} 0 R`)
            .join(" ")} >>`
        : "") +
      " >>";
    const pageIds = [];
    // Page objects are numbered in pairs (contents, page), so links can point ahead.
    const firstPage = next;
    const pageId = (n) => firstPage + 2 * (n - 1) + 1;
    let annotId = next + 2 * this.pages.length;
    const annots = [];
    this.pages.forEach((ops, i) => {
      const content = ascii(ops.join("\n"));
      const contentId = next++;
      object(contentId, `<< /Length ${content.length} >>`, content);
      const id = next++;
      pageIds.push(id);
      const links = (this.links[i] || []).filter(
        (l) => l.pageNumber <= this.pages.length,
      );
      const ids = links.map((l) => {
        annots.push([annotId, l]);
        return annotId++;
      });
      object(
        id,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Resources ${resources} /Contents ${contentId} 0 R${ids.length ? ` /Annots [${ids.map((a) => a + " 0 R").join(" ")}]` : ""} >>`,
      );
    });
    for (const [id, l] of annots)
      object(
        id,
        `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${num(l.x)} ${num(this.height - l.y - l.h)} ${num(l.x + l.w)} ${num(this.height - l.y)}] /Dest [${pageId(l.pageNumber)} 0 R /XYZ 0 ${num(this.height - l.top)} 0] >>`,
      );
    next = annotId;
    let infoId = 0;
    const info = Object.entries(this.info || {}).filter(([, v]) => v);
    if (info.length) {
      infoId = next++;
      // UTF-16 text strings, so any title shows correctly.
      const literal = (v) =>
        "<FEFF" +
        Array.from(String(v), (ch) =>
          Array.from({ length: ch.length }, (_, i) =>
            ch.charCodeAt(i).toString(16).padStart(4, "0"),
          ).join(""),
        ).join("") +
        ">";
      object(
        infoId,
        `<< ${info.map(([k, v]) => `/${k} ${literal(v)}`).join(" ")} >>`,
      );
    }
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(
      2,
      `<< /Type /Pages /Kids [${pageIds.map((id) => id + " 0 R").join(" ")}] /Count ${pageIds.length} >>`,
    );
    const xref = size;
    let table = `xref\n0 ${next}\n0000000000 65535 f \n`;
    for (let id = 1; id < next; id++)
      table += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    push(table);
    push(
      `trailer\n<< /Size ${next} /Root 1 0 R${infoId ? ` /Info ${infoId} 0 R` : ""} >>\nstartxref\n${xref}\n%%EOF\n`,
    );
    const out = new Uint8Array(size);
    let at = 0;
    for (const bytes of chunks) {
      out.set(bytes, at);
      at += bytes.length;
    }
    return out.buffer;
  }
}

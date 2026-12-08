/*
THEME COLOURS IN THE CSS (build step, runs in Node — not shipped to browsers).
vite.config.js adds this PostCSS plugin. Nobody has to edit colours by hand:
keep writing normal colours (#163e32, white, rgba(...)) in any feature CSS.

1. Every colour in a colour property is wrapped in a CSS variable that falls
   back to the original colour:
     color: #173c32;  ->  color: var(--tf173c32, #173c32);
   With no theme chosen (or "forest") the variable is never set, so the
   browser uses the original colour: the original design stays pixel for pixel.
2. The `@nidel-theme-colours;` line in themes.css becomes one property that
   lists every variable name. When someone picks a theme, theme-store.js reads
   that list and sets each variable to its themed colour (themes.js).

The letter after --t says how the colour is used (f text, b fill, l line,
s shadow); an "x" marks status colours that hue themes keep as they are.
Print rules are left alone. A colour added while `npm run dev` is running
stays unthemed until the dev server restarts.
*/
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_THEME,
  THEMES,
  THEME_LIST_PROPERTY,
  formatColor,
  mapColor,
  parseColor,
  variableName,
} from "./themes.js";

const FG =
  /^(?:color|fill|stroke|caret-color|accent-color|outline(?:-color)?|text-decoration(?:-color)?|text-emphasis(?:-color)?|-webkit-text-(?:fill|stroke)-color)$/;
const LINE =
  /^(?:border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?|column-rule(?:-color)?|scrollbar-color)$/;
const BG = /^(?:background(?:-color|-image)?|stop-color|flood-color)$/;
const SHADOW = /^(?:box-shadow|text-shadow|filter)$/;
const contextOf = (prop) =>
  FG.test(prop)
    ? "fg"
    : LINE.test(prop)
      ? "line"
      : BG.test(prop)
        ? "bg"
        : SHADOW.test(prop)
          ? "shadow"
          : "";

// Status colours keep their meaning in every hue theme.
const STATUS_SELECTOR =
  /\.(?:is-)?(?:pass|done|ready|complete|completed|valid|available|all_done)(?![\w-])|rated-pass|success|confirmation-notice|\.iw-status|\.ip-status|\.ip-legend/;
const STATUS_VARIABLE =
  /pass|defective|marginal|-ni(?:-|$)|success|error|danger|warning/;

// url(...) and strings are skipped; var(--x) is themed when --x holds one colour.
const TOKEN =
  /url\((?:"[^"]*"|'[^']*'|[^)]*)\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|var\(\s*(--[\w-]+)\s*\)|#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|\b(?:white|black)\b/gi;

const MARKER = "nidel-theme-colours";

// Is this colour changed by at least one theme? (Otherwise it is left as is.)
const themed = new Map();
function changedByATheme(colour, ctx, status) {
  const name = variableName(colour, ctx, status);
  if (!themed.has(name)) {
    const original = formatColor(colour);
    themed.set(
      name,
      THEMES.some(
        (t) =>
          t.id !== DEFAULT_THEME &&
          formatColor(mapColor(colour, t.id, ctx, status)) !== original,
      ),
    );
  }
  return themed.get(name) ? name : "";
}

function inPrint(node) {
  for (let p = node.parent; p; p = p.parent)
    if (p.type === "atrule" && p.name === "media" && /print/.test(p.params))
      return true;
  return false;
}
function statusRule(node) {
  for (let p = node.parent; p; p = p.parent)
    if (p.type === "rule") return STATUS_SELECTOR.test(p.selector);
  return false;
}

// Rewrites colours in place and adds each variable name to `used`.
function themeRoot(root, colourVariables, used) {
  root.walkDecls((decl) => {
    if (decl.prop.startsWith("--")) return;
    const ctx = contextOf(decl.prop.toLowerCase());
    if (!ctx || inPrint(decl)) return;
    const status = statusRule(decl);
    const value = decl.value.replace(TOKEN, (token, variable) => {
      if (/^(?:url\(|["'])/i.test(token)) return token;
      const colour = variable
        ? colourVariables.get(variable)
        : parseColor(token);
      if (!colour) return token;
      const name = changedByATheme(
        colour,
        ctx,
        status || (!!variable && STATUS_VARIABLE.test(variable)),
      );
      if (!name) return token;
      used.add(name);
      return `var(--${name}, ${token})`;
    });
    if (value !== decl.value) decl.value = value;
  });
}

function cssFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) cssFiles(full, out);
    else if (entry.name.endsWith(".css")) out.push(full);
  }
  return out;
}

// Reads every CSS file once per change: custom properties that hold a single
// colour (--rb-brand: #284c39) and every theme variable the files use.
let scanned = { signature: "", colourVariables: new Map(), used: new Set() };
function scan(srcDir, postcss) {
  const files = cssFiles(srcDir).sort();
  const signature = files
    .map((f) => {
      const s = fs.statSync(f);
      return `${f}:${s.mtimeMs}:${s.size}`;
    })
    .join("|");
  if (signature === scanned.signature) return scanned;
  const roots = files.map((f) =>
    postcss.parse(fs.readFileSync(f, "utf8"), { from: f }),
  );
  const colourVariables = new Map();
  for (const root of roots)
    root.walkDecls(/^--/, (decl) => {
      const colour = parseColor(decl.value);
      if (colour) colourVariables.set(decl.prop, colour);
    });
  const used = new Set();
  for (const root of roots) themeRoot(root, colourVariables, used);
  scanned = { signature, colourVariables, used };
  return scanned;
}

export default function themeCss({ srcDir }) {
  return {
    postcssPlugin: "nidel-theme-colours",
    Once(root, { postcss }) {
      const file = root.source?.input?.file || "";
      if (/node_modules/.test(file)) return;
      const { colourVariables, used } = scan(srcDir, postcss);
      themeRoot(root, colourVariables, new Set());
      root.walkAtRules(MARKER, (rule) => {
        const names = [...used].sort().join(" ");
        rule.replaceWith(
          postcss.parse(`:root { ${THEME_LIST_PROPERTY}: ${names}; }`, {
            from: file,
          }),
        );
      });
    },
  };
}
themeCss.postcss = true;

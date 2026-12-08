/*
COLOUR THEMES: the list of themes people can pick from the profile menu, and
the colour maths that turns each original NiDel colour into its themed version.
Shared by the build (theme-css-plugin.js wraps every CSS colour in a
variable) and the browser (theme-store.js fills those variables in for the
chosen theme, ThemeMenu shows swatches). Adding a theme here costs no CSS.

Only colours change. Layout, sizes, fonts and text stay exactly the same.
"forest" is the original design: choosing it removes every override.

How a colour is themed (OKLCH = lightness, chroma, hue):
- Hue themes (Ocean, Plum, Graphite) turn the brand greens and their tinted
  neutrals to a new hue but keep their lightness, so contrast is unchanged.
  Status colours stay as they are: red defects, amber warnings, purple
  questions, blue info and green "pass/done" badges.
- The dark theme (Midnight) flips light surfaces to dark and dark text to
  light, using where the colour is used (text, background, line or shadow) so
  every text/background pair stays readable.
*/

export const DEFAULT_THEME = "forest";
export const THEME_STORAGE_KEY = "nidel.theme";
// The chosen theme's generated CSS, kept so index.html can apply it before
// the first paint on the next visit.
export const THEME_CSS_STORAGE_KEY = "nidel.themeColours";
// themes.css lists every colour variable the CSS uses in this property.
export const THEME_LIST_PROPERTY = "--nidel-theme-colours";

export const THEMES = [
  {
    id: "forest",
    name: "Forest",
    note: "The original NiDel green",
  },
  {
    id: "ocean",
    name: "Ocean",
    note: "Deep navy with a sky-blue accent",
    hue: 250,
    spread: 0.9,
    chroma: 1.25,
  },
  {
    id: "plum",
    name: "Plum",
    note: "Rich plum with soft lilac",
    hue: 335,
    spread: 0.55,
    chroma: 1.15,
  },
  {
    id: "graphite",
    name: "Graphite",
    note: "Quiet greys, very little colour",
    hue: 255,
    spread: 0,
    chroma: 0.16,
  },
  {
    id: "midnight",
    name: "Midnight",
    note: "Dark mode, easier on the eyes at night",
    dark: true,
  },
];

const BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]));
export const isTheme = (id) => Object.hasOwn(BY_ID, id || "");

// Where a colour is used decides how the dark theme treats it.
// fg = text and icons, bg = fills, line = borders, shadow = shadows.
const LETTER = { fg: "f", bg: "b", line: "l", shadow: "s" };
const CONTEXT = { f: "fg", b: "bg", l: "line", s: "shadow" };

const NAMED = { white: "#ffffff", black: "#000000" };

// "#163e32", "#fff", "rgba(0, 0, 0, 0.4)", "white" -> { r, g, b, a } or null.
export function parseColor(text) {
  let s = String(text).trim().toLowerCase();
  s = NAMED[s] || s;
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 5 || h.length === 7) return null;
    if (h.length <= 4) h = [...h].map((x) => x + x).join("");
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  m = s.match(/^rgba?\(([^)]*)\)$/);
  if (!m) return null;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  const channel = (p) =>
    p.endsWith("%") ? (parseFloat(p) / 100) * 255 : parseFloat(p);
  const alpha = (p) =>
    p === undefined ? 1 : p.endsWith("%") ? parseFloat(p) / 100 : +p;
  const c = {
    r: channel(parts[0]),
    g: channel(parts[1]),
    b: channel(parts[2]),
    a: alpha(parts[3]),
  };
  return Object.values(c).every(Number.isFinite) ? c : null;
}

const hex2 = (n) =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, "0");

// { r, g, b, a } -> "#rrggbb" or "#rrggbbaa".
export function formatColor({ r, g, b, a = 1 }) {
  const alpha = Math.round(a * 255) >= 255 ? "" : hex2(a * 255);
  return "#" + hex2(r) + hex2(g) + hex2(b) + alpha;
}

const toLinear = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toGamma = (c) =>
  255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function toOklch({ r, g, b }) {
  const R = toLinear(r),
    G = toLinear(g),
    B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  let H = (Math.atan2(Bb, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { L, C: Math.hypot(A, Bb), H };
}

function linearRgb(L, C, H) {
  const h = (H * Math.PI) / 180;
  const A = C * Math.cos(h),
    B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
const inGamut = (rgb) => rgb.every((v) => v >= -0.0001 && v <= 1.0001);

// OKLCH -> { r, g, b }. Colours a screen cannot show lose chroma until they fit.
export function fromOklch(L, C, H) {
  L = Math.min(1, Math.max(0, L));
  let rgb = linearRgb(L, C, H);
  if (!inGamut(rgb)) {
    let lo = 0,
      hi = C;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(linearRgb(L, mid, H))) lo = mid;
      else hi = mid;
    }
    rgb = linearRgb(L, lo, H);
  }
  const [r, g, b] = rgb.map((v) => toGamma(Math.min(1, Math.max(0, v))));
  return { r, g, b };
}

// Brand greens/limes and the green-tinted neutrals built from them.
const BRAND_HUE = 160;
const isBrand = ({ C, H }) => C >= 0.004 && H >= 95 && H <= 195;

// Dark theme lightness: 1 (white) -> 0.21, 0.25 (dark text) -> 0.92.
// Colours lighter than PIVOT count as "light", darker ones as "dark".
const flip = (L) => Math.min(1, Math.max(0, 1.1567 - 0.9467 * L));
const PIVOT = 0.594;

function darken(c, ctx, semantic) {
  let { L, C, H } = c;
  const light = L >= PIVOT;
  if (ctx === "fg") {
    if (!light) L = flip(L);
  } else if (ctx === "line") {
    if (light) C *= 0.8;
    L = flip(L);
  } else if (light) {
    // bg and shadow: light fills become dark surfaces.
    L = flip(L);
    C *= 0.75;
  } else if (ctx === "bg" && C >= 0.04) {
    // Coloured buttons and bars stay coloured but lift off the dark page.
    L = Math.max(L, 0.4);
  }
  // Greys and whites become a calm green-tinted charcoal.
  if (!semantic && C < 0.02 && L < 0.5) {
    H = BRAND_HUE + 5;
    C = Math.max(C, 0.009);
  }
  return { L, C, H };
}

/**
 * The themed version of one colour.
 * @param color   { r, g, b, a } from parseColor
 * @param themeId one of THEMES
 * @param ctx     "fg" | "bg" | "line" | "shadow"
 * @param semantic true for status colours (pass, done, success…)
 * @returns { r, g, b, a } — the same object when the theme leaves it alone.
 */
export function mapColor(color, themeId, ctx = "bg", semantic = false) {
  const theme = BY_ID[themeId];
  if (!theme || themeId === DEFAULT_THEME || !color || color.a === 0)
    return color;
  let c = toOklch(color);
  let changed = false;
  if (theme.hue !== undefined && !semantic && isBrand(c)) {
    c = {
      L: c.L,
      C: c.C * theme.chroma,
      H: (theme.hue + (c.H - BRAND_HUE) * theme.spread + 360) % 360,
    };
    changed = true;
  }
  if (theme.dark) {
    c = darken(c, ctx, semantic);
    changed = true;
  }
  if (!changed) return color;
  return { ...fromOklch(c.L, c.C, c.H), a: color.a };
}

// Hex string in, hex string out (used for swatches and the browser bar colour).
export function themedHex(hex, themeId, ctx = "bg") {
  const c = parseColor(hex);
  return c ? formatColor(mapColor(c, themeId, ctx)) : hex;
}

// Three dots for the theme picker: brand, accent, page.
export function swatchFor(themeId) {
  return [
    themedHex("#163e32", themeId, "bg"),
    themedHex("#d7eda8", themeId, "bg"),
    themedHex("#fcfdf9", themeId, "bg"),
  ];
}

// The CSS variable for one colour (without the leading --), e.g. "tb163e32":
// t + where it is used (f/b/l/s) + "x" for status colours + the colour.
export function variableName(colour, ctx, status = false) {
  return "t" + LETTER[ctx] + (status ? "x" : "") + formatColor(colour).slice(1);
}

/**
 * CSS that sets every listed variable for one theme, e.g.
 * @media screen{:root[data-theme="ocean"]{--tb163e32:#223656;…}}
 * Variables a theme leaves alone are skipped (they keep the original colour).
 * Screens only: printed pages keep the original colours.
 */
export function themeStyleSheet(themeId, names) {
  const theme = BY_ID[themeId];
  if (!theme || themeId === DEFAULT_THEME) return "";
  const lines = theme.dark ? ["color-scheme:dark"] : [];
  for (const name of names) {
    const m = /^t([fbls])(x?)([0-9a-f]{6}(?:[0-9a-f]{2})?)$/.exec(name);
    if (!m) continue;
    const original = "#" + m[3];
    const out = formatColor(
      mapColor(parseColor(original), themeId, CONTEXT[m[1]], m[2] === "x"),
    );
    if (out !== original) lines.push(`--${name}:${out}`);
  }
  return `@media screen{:root[data-theme="${themeId}"]{${lines.join(";")}}}`;
}

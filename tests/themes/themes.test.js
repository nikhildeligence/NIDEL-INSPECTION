import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import postcss from "postcss";
import {
  DEFAULT_THEME,
  THEMES,
  formatColor,
  isTheme,
  mapColor,
  parseColor,
  themeStyleSheet,
  toOklch,
  variableName,
} from "../../src/features/themes/themes.js";
import themeCss from "../../src/features/themes/theme-css-plugin.js";

const hex = (h, theme, ctx, status) =>
  formatColor(mapColor(parseColor(h), theme, ctx, status));
// WCAG contrast ratio between two hex colours.
function contrast(a, b) {
  const lum = (h) => {
    const { r, g, b: bl } = parseColor(h);
    const f = (c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

test("colours are read and written the way the CSS writes them", () => {
  assert.equal(formatColor(parseColor("#163E32")), "#163e32");
  assert.equal(formatColor(parseColor("#fff")), "#ffffff");
  assert.equal(formatColor(parseColor("white")), "#ffffff");
  assert.equal(formatColor(parseColor("rgba(20, 63, 50, 0.5)")), "#143f3280");
  assert.equal(formatColor(parseColor("rgb(0 0 0 / 40%)")), "#00000066");
  assert.equal(parseColor("#12345"), null);
  assert.equal(parseColor("currentColor"), null);
  assert.ok(isTheme("ocean") && isTheme(DEFAULT_THEME) && !isTheme("nope"));
});

test("the default theme and unknown themes leave every colour alone", () => {
  for (const c of ["#163e32", "#d7eda8", "#a3301f", "#ffffff"]) {
    const colour = parseColor(c);
    assert.equal(mapColor(colour, DEFAULT_THEME, "fg"), colour);
    assert.equal(mapColor(colour, "nope", "bg"), colour);
  }
  assert.equal(themeStyleSheet(DEFAULT_THEME, ["tb163e32"]), "");
});

test("hue themes recolour the brand but keep status colours and lightness", () => {
  for (const t of THEMES.filter((x) => x.hue !== undefined)) {
    // Red defects, amber warnings, purple questions, blue info: unchanged.
    for (const c of ["#a3301f", "#96600c", "#5b3fa0", "#2b5592", "#ffffff"])
      assert.equal(hex(c, t.id, "fg"), c, `${t.id} kept ${c}`);
    // Green "pass/done" badges keep their meaning too.
    assert.equal(hex("#2f7a4b", t.id, "bg", true), "#2f7a4b");
    // Brand green changes but stays as light/dark as before.
    const themed = hex("#163e32", t.id, "bg");
    assert.notEqual(themed, "#163e32");
    const before = toOklch(parseColor("#163e32")).L;
    const after = toOklch(parseColor(themed)).L;
    assert.ok(Math.abs(before - after) < 0.01, `${t.id} lightness`);
  }
});

test("midnight keeps text readable on every common pairing", () => {
  const pairs = [
    ["#173c32", "#fcfdf9"], // body text on the page
    ["#68766e", "#ffffff"], // muted text on a card
    ["#9b3529", "#fff4ef"], // error text in an error box
    ["#ffffff", "#163e32"], // white text on a primary button
    ["#284c39", "#eef5ef"], // brand text on a soft brand chip
  ];
  for (const [fg, bg] of pairs) {
    const ratio = contrast(
      hex(fg, "midnight", "fg"),
      hex(bg, "midnight", "bg"),
    );
    assert.ok(ratio >= 4.5, `${fg} on ${bg}: ${ratio.toFixed(2)}`);
  }
  // Surfaces turn dark, and a dark button stays dark.
  assert.ok(toOklch(parseColor(hex("#ffffff", "midnight", "bg"))).L < 0.3);
  assert.ok(toOklch(parseColor(hex("#163e32", "midnight", "bg"))).L < 0.5);
});

test("a theme's style sheet sets only the variables it changes", () => {
  const names = [
    variableName(parseColor("#163e32"), "bg"),
    variableName(parseColor("#a3301f"), "fg"),
    variableName(parseColor("#2f7a4b"), "fg", true),
    "not-a-theme-variable",
  ];
  assert.deepEqual(names.slice(0, 3), ["tb163e32", "tfa3301f", "tfx2f7a4b"]);
  const ocean = themeStyleSheet("ocean", names);
  assert.match(ocean, /^@media screen\{:root\[data-theme="ocean"\]\{/);
  assert.match(ocean, /--tb163e32:#[0-9a-f]{6}/);
  assert.doesNotMatch(ocean, /tfa3301f|tfx2f7a4b|not-a-theme/);
  const midnight = themeStyleSheet("midnight", names);
  assert.match(midnight, /color-scheme:dark/);
  assert.match(midnight, /--tfa3301f:/);
});

test("the build wraps colours with the original as fallback", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nidel-themes-"));
  const css = `
    .card { --brand: #284c39; color: #173c32; background: #fff url("a#fff.svg");
      border: 1px solid #e1e7df; box-shadow: 0 4px 9px rgba(20, 63, 50, 0.1); }
    .card a { color: var(--brand); content: "#fff"; }
    .bk-review.is-all_done { background: #f3f8f2; }
    .error { color: #9b3529; }
    #add { color: transparent; }
    @media print { .card { color: #173c32; } }
    @nidel-theme-colours;`;
  fs.writeFileSync(path.join(dir, "a.css"), css);
  const out = (
    await postcss([themeCss({ srcDir: dir })]).process(css, {
      from: path.join(dir, "a.css"),
    })
  ).css;
  fs.rmSync(dir, { recursive: true });
  assert.match(out, /color: var\(--tf173c32, #173c32\);/);
  assert.match(out, /background: var\(--tbffffff, #fff\) url\("a#fff\.svg"\)/);
  assert.match(out, /border: 1px solid var\(--tle1e7df, #e1e7df\)/);
  assert.match(out, /var\(--ts143f321a, rgba\(20, 63, 50, 0\.1\)\)/);
  assert.match(out, /color: var\(--tf284c39, var\(--brand\)\)/);
  assert.match(out, /content: "#fff"/);
  assert.match(out, /--brand: #284c39;/); // declarations of variables untouched
  assert.match(out, /var\(--tbxf3f8f2, #f3f8f2\)/); // status colour
  assert.match(out, /#add \{ color: transparent; \}/);
  assert.match(out, /@media print \{ \.card \{ color: #173c32; \} \}/);
  // The list the browser reads to build a theme.
  const list = out.match(/--nidel-theme-colours: ([^;]+);/)[1].split(" ");
  assert.ok(list.includes("tf173c32") && list.includes("tf9b3529"));
  assert.ok(!out.includes("@nidel-theme-colours"));
});

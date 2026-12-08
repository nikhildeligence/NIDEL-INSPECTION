/*
THEME CHOICE (browser only): remembers the chosen colour theme in this
browser's localStorage. Nothing is sent to the server, so another browser or
device keeps its own choice.
Applying a theme = data-theme on <html> plus a <style id="nidel-theme-colours">
that fills in the colour variables theme-css-plugin.js put in the CSS (the
values come from themes.js). The public homepage (/) keeps the original colours.
That style is saved too, so index.html can apply it before the first paint on
the next visit (no flash of the default colours).
*/
import { useSyncExternalStore } from "react";
import {
  DEFAULT_THEME,
  THEME_CSS_STORAGE_KEY,
  THEME_LIST_PROPERTY,
  THEME_STORAGE_KEY,
  isTheme,
  themeStyleSheet,
  themedHex,
} from "./themes.js";

const STYLE_ID = "nidel-theme-colours";
const browser = typeof window !== "undefined";
const listeners = new Set();
let current = readSaved();
let shown = true;
let styled = "";

function readSaved() {
  try {
    const id = localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(id) ? id : DEFAULT_THEME;
  } catch {
    // Storage blocked (private mode): the original colours.
    return DEFAULT_THEME;
  }
}

// Writes the colour variables for one theme (once per theme and page load).
function writeColours(id) {
  if (styled === id) return;
  const names = getComputedStyle(document.documentElement)
    .getPropertyValue(THEME_LIST_PROPERTY)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!names.length) return; // Styles not loaded yet: try again next time.
  const css = themeStyleSheet(id, names);
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = css;
  styled = id;
  try {
    localStorage.setItem(THEME_CSS_STORAGE_KEY, css);
  } catch {
    // Not cached: the next visit applies the theme a moment later.
  }
}

function apply() {
  if (!browser) return;
  const id = shown ? current : DEFAULT_THEME;
  if (id !== DEFAULT_THEME) writeColours(id);
  const root = document.documentElement;
  if (id === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = id;
  // The browser's address-bar colour on phones follows the theme too
  // ("shadow" keeps this dark colour dark in Midnight).
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.dataset.original ??= meta.content;
    meta.content = themedHex(meta.dataset.original, id, "shadow");
  }
}

function notify() {
  for (const listener of listeners) listener();
}

export function getTheme() {
  return current;
}

export function setTheme(id) {
  if (!isTheme(id)) return;
  current = id;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Not saved, but still used until the page is closed.
  }
  apply();
  notify();
}

// AppRouter calls this on every page change: themes apply everywhere except
// the public homepage.
export function showThemeOn(path) {
  shown = path !== "/";
  apply();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The current theme id, kept up to date (also when another tab changes it).
export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme, () => DEFAULT_THEME);
}

if (browser)
  window.addEventListener("storage", (e) => {
    if (e.key !== THEME_STORAGE_KEY && e.key !== null) return;
    current = readSaved();
    apply();
    notify();
  });

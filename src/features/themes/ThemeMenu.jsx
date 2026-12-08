/*
THEME CHOICES: the list of colour themes shown under "Change theme" in the
profile menu (features/top-menus/ProfileMenu.jsx). A theme applies straight
away and is saved in this browser only (theme-store.js). Only colours change.
Arrow keys move between themes, like radio buttons.
*/
import "./themes.css";
import React, { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { DEFAULT_THEME, THEMES, swatchFor } from "./themes.js";
import { setTheme, useTheme } from "./theme-store.js";

const SWATCHES = Object.fromEntries(THEMES.map((t) => [t.id, swatchFor(t.id)]));

export default function ThemeMenu({ labelledBy, autoFocus = false }) {
  const theme = useTheme();
  const group = useRef(null);

  useEffect(() => {
    if (autoFocus)
      group.current?.querySelector('[aria-checked="true"]')?.focus();
  }, [autoFocus]);

  function onKeyDown(e) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[
      e.key
    ];
    const at = THEMES.findIndex((t) => t.id === theme);
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? THEMES.length - 1
          : step
            ? (at + step + THEMES.length) % THEMES.length
            : -1;
    if (next < 0) return;
    e.preventDefault();
    setTheme(THEMES[next].id);
    group.current?.querySelectorAll('[role="radio"]')[next]?.focus();
  }

  return (
    <div className="theme-picker">
      <div
        role="radiogroup"
        aria-labelledby={labelledBy}
        ref={group}
        onKeyDown={onKeyDown}
      >
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={theme === t.id}
            tabIndex={theme === t.id ? 0 : -1}
            className="theme-picker-option"
            onClick={() => setTheme(t.id)}
          >
            <span className="theme-picker-swatch" aria-hidden="true">
              {SWATCHES[t.id].map((colour, i) => (
                <i key={i} style={{ background: colour }} />
              ))}
            </span>
            <span className="theme-picker-text">
              <strong>
                {t.name}
                {t.id === DEFAULT_THEME && <em> · Default</em>}
              </strong>
              <span>{t.note}</span>
            </span>
            {theme === t.id && (
              <Check className="theme-picker-check" size={17} />
            )}
          </button>
        ))}
      </div>
      <div className="theme-picker-note">
        Saved in this browser only. PDF reports always keep the standard NiDel
        colours.
      </div>
    </div>
  );
}

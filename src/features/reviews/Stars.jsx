/*
STARS: a row of five stars showing a rating (averages fill part of a star),
and StarPicker, the five tappable stars a client rates with (arrow keys work
too, like radio buttons). Styles: reviews.css.
*/
import "./reviews.css";
import React, { useRef, useState } from "react";
import { averageText, starsText } from "./review-model.js";

const STAR =
  "M12 2.6l2.9 6 6.6.8-4.9 4.5 1.3 6.6L12 17.2l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8z";

function Star({ size, part }) {
  return (
    <span className="rv-star" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path className="rv-star-empty" d={STAR} />
      </svg>
      {part > 0 && (
        <span className="rv-star-fill" style={{ width: `${part * 100}%` }}>
          <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path className="rv-star-full" d={STAR} />
          </svg>
        </span>
      )}
    </span>
  );
}

export function Stars({ value = 0, size = 16, label }) {
  return (
    <span
      className="rv-stars"
      role="img"
      aria-label={label || `${averageText(value)} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          part={Math.max(0, Math.min(1, value - i + 1))}
        />
      ))}
    </span>
  );
}

export function StarPicker({ value, onChange, size = 38, label, disabled }) {
  const [hover, setHover] = useState(0);
  const group = useRef(null);
  const shown = hover || value;
  function onKeyDown(e) {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[
      e.key
    ];
    if (!step) return;
    e.preventDefault();
    const next = Math.min(5, Math.max(1, (value || 0) + step));
    onChange(next);
    group.current?.querySelectorAll('[role="radio"]')[next - 1]?.focus();
  }
  return (
    <div
      className="rv-picker"
      role="radiogroup"
      aria-label={label}
      ref={group}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHover(0)}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={starsText(n)}
          tabIndex={value ? (value === n ? 0 : -1) : n === 1 ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(n)}
          onMouseEnter={() => setHover(n)}
        >
          <Star size={size} part={n <= shown ? 1 : 0} />
        </button>
      ))}
    </div>
  );
}

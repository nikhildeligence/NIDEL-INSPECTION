/*
DRAG TO REORDER, with no extra library. Works with a mouse, a finger and the
keyboard: press and drag the ⋮⋮ handle, or focus the handle and use the up and
down arrow keys. The list scrolls when dragging near its top or bottom edge.
*/
import React, { useEffect, useRef, useState } from "react";
import { GripVertical } from "lucide-react";

export default function SortableList({
  items,
  getId,
  onMove,
  renderItem,
  className,
  itemClassName,
  label = "item",
}) {
  const nodes = useRef(new Map()),
    drag = useRef(null);
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!state) return;
    const cancel = (e) => {
      if (e.key === "Escape") {
        drag.current = null;
        setState(null);
      }
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [state]);

  function start(e, index) {
    if (e.button > 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rects = items.map((item) =>
      nodes.current.get(getId(item))?.getBoundingClientRect(),
    );
    if (rects.some((r) => !r)) return;
    const scroller =
      nodes.current
        .get(getId(items[index]))
        .closest(".rb-modal-body, .cap-page") || document.scrollingElement;
    drag.current = {
      index,
      startY: e.clientY,
      rects,
      scroller,
      startScroll: scroller.scrollTop,
      target: index,
    };
    setState({ index, dy: 0, target: index });
  }
  function move(e) {
    const d = drag.current;
    if (!d) return;
    // Scroll when the pointer is near the edge of the scrolling area.
    const box =
      d.scroller === document.scrollingElement
        ? { top: 0, bottom: innerHeight }
        : d.scroller.getBoundingClientRect();
    if (e.clientY < box.top + 48) d.scroller.scrollTop -= 12;
    else if (e.clientY > box.bottom - 48) d.scroller.scrollTop += 12;
    const dy = e.clientY - d.startY + (d.scroller.scrollTop - d.startScroll);
    const from = d.rects[d.index];
    const centre = from.top + from.height / 2 + dy;
    let target = 0;
    d.rects.forEach((r, i) => {
      if (i !== d.index && r.top + r.height / 2 < centre) target++;
    });
    d.target = target;
    setState({ index: d.index, dy, target });
  }
  function end() {
    const d = drag.current;
    drag.current = null;
    setState(null);
    if (d && d.target !== d.index) onMove(d.index, d.target);
  }

  // How far the other items slide to make room for the one being dragged.
  function shift(i) {
    if (!state || i === state.index) return 0;
    const d = drag.current;
    if (!d) return 0;
    const gap =
      d.rects.length > 1 ? Math.max(0, d.rects[1].top - d.rects[0].bottom) : 0;
    const size = d.rects[state.index].height + gap;
    if (state.index < state.target && i > state.index && i <= state.target)
      return -size;
    if (state.index > state.target && i < state.index && i >= state.target)
      return size;
    return 0;
  }

  return (
    <ul className={className}>
      {items.map((item, i) => {
        const id = getId(item),
          dragging = state?.index === i;
        const handle = (
          <button
            type="button"
            className="rb-handle"
            aria-label={`Drag to reorder ${label}. Or use the up and down arrow keys.`}
            onPointerDown={(e) => start(e, i)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onKeyDown={(e) => {
              const to =
                e.key === "ArrowUp"
                  ? i - 1
                  : e.key === "ArrowDown"
                    ? i + 1
                    : null;
              if (to === null || to < 0 || to >= items.length) return;
              e.preventDefault();
              onMove(i, to);
              // Keep focus on the same handle after it moves.
              requestAnimationFrame(() =>
                nodes.current.get(id)?.querySelector(".rb-handle")?.focus(),
              );
            }}
          >
            <GripVertical size={18} />
          </button>
        );
        return (
          <li
            key={id}
            ref={(el) =>
              el ? nodes.current.set(id, el) : nodes.current.delete(id)
            }
            className={itemClassName(item) + (dragging ? " is-dragging" : "")}
            style={{
              transform: dragging
                ? `translateY(${state.dy}px)`
                : state
                  ? `translateY(${shift(i)}px)`
                  : undefined,
              transition: dragging
                ? "none"
                : state
                  ? "transform 0.15s ease"
                  : undefined,
              position: dragging ? "relative" : undefined,
            }}
          >
            {renderItem(item, i, handle)}
          </li>
        );
      })}
    </ul>
  );
}

export const arrayMove = (list, from, to) => {
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
};

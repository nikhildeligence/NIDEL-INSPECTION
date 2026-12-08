/*
DROPDOWN BEHAVIOUR shared by the notification bell and the profile menu:
open/closed state, and closing on Escape (focus returns to the button), on a
click outside, or when keyboard focus moves away.
*/
import { useEffect, useRef, useState } from "react";

export function useDropdown() {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null),
    button = useRef(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (!wrap.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  // Tabbing out closes it; clicks inside the panel keep it open.
  const onBlur = (e) => {
    if (open && e.relatedTarget && !wrap.current?.contains(e.relatedTarget))
      setOpen(false);
  };

  return { open, setOpen, wrap, button, onBlur };
}

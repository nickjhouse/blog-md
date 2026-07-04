"use client";

import { useEffect, useRef } from "react";

// Focus management for aria-modal dialogs: initial focus, Tab/Shift+Tab trap,
// Escape-to-close, and focus restoration to the opener on close. Without this,
// aria-modal="true" is a lie — keyboard/screen-reader users can tab straight
// out of the dialog into the inert page behind it.
//
// Usage: const ref = useModalA11y(isOpen, onClose); attach `ref` (plus
// tabIndex={-1}, as a focus fallback) to the dialog container. `active` exists
// because most of our dialogs are conditionally rendered — hooks can't be —
// so the hook lives in the parent and only engages while the dialog is up.

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useModalA11y(active: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Latest-callback ref so a new onClose identity each render doesn't tear
  // down and re-run the whole focus effect. Updated in an effect (not during
  // render) per the react-hooks/refs rule.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!active) return;
    const node = ref.current;
    if (!node) return;

    const previous = document.activeElement as HTMLElement | null;

    // getClientRects() filters hidden elements (display:none etc.) without
    // the offsetParent pitfalls inside position:fixed overlays.
    const focusables = () =>
      Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0,
      );

    (focusables()[0] ?? node).focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // stopPropagation: with stacked dialogs (e.g. cropper over picker),
        // Escape/Tab must only act on the innermost one.
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      e.stopPropagation();
      const els = focusables();
      if (els.length === 0) {
        e.preventDefault();
        return;
      }
      const first = els[0];
      const last = els[els.length - 1];
      const current = document.activeElement;
      if (e.shiftKey) {
        if (current === first || !node.contains(current)) {
          e.preventDefault();
          last.focus();
        }
      } else if (current === last || !node.contains(current)) {
        e.preventDefault();
        first.focus();
      }
    };

    node.addEventListener("keydown", onKeyDown);
    return () => {
      node.removeEventListener("keydown", onKeyDown);
      previous?.focus?.();
    };
  }, [active]);

  return ref;
}

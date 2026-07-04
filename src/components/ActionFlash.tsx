"use client";

import { useEffect, useRef, useState } from "react";

// Transient failure notice for optimistic-update buttons (like/save/copy).
// Those buttons revert on failure, but a silent revert reads as "nothing
// happened" — this floats a small dismissing message next to the control.
// Usage: const { flash, message } = useActionFlash();
//   wrap the button in a `relative` container and render <ActionFlash
//   message={message} />; call flash("Couldn't …") in the catch path.
export function useActionFlash(durationMs = 2500) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function flash(msg: string) {
    setMessage(msg);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), durationMs);
  }

  return { flash, message };
}

export function ActionFlash({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <span
      role="alert"
      className="absolute left-1/2 top-full z-10 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border border-(--border) bg-(--surface) px-2 py-1 text-xs text-(--danger) shadow-sm"
    >
      {message}
    </span>
  );
}

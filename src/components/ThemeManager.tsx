"use client";

import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { switchTheme } from "@/lib/theme-switch";

// Re-assert the stored theme on the <html> element. The inline <body> script
// handles the very first paint, but the not-found / error renders don't reliably
// keep the script-applied class (Next builds those pages' <head> from metadata
// and the imperative class can be dropped). This re-applies it React-side on
// mount AND on every route change, BEFORE paint (layout effect), so a 404 or any
// navigation can't strand the page in the wrong theme.
function applyStoredTheme() {
  try {
    const t = localStorage.getItem("theme");
    const dark = t
      ? t === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    const el = document.documentElement;
    el.classList.toggle("dark", dark);
    el.style.colorScheme = dark ? "dark" : "light";
  } catch {
    // localStorage / matchMedia unavailable — leave defaults.
  }
}

// useLayoutEffect runs before the browser paints (no flash); fall back to
// useEffect during SSR to avoid the "useLayoutEffect does nothing on the server"
// warning.
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

// Light/dark image pairs in posts (see src/lib/themed-image.ts), and the nav
// logo when a dark brand mark is set, render both images and CSS hides the
// off-theme one. That hidden one is display:none +
// loading="lazy", so it would only download on the reader's first toggle — a
// visible blank/jump while it loads. Once the page has finished loading and the
// browser is idle, switch the hidden halves to eager so they download (and
// decode) in the background; the first toggle is then instant. Waiting for
// `load` + idle keeps this off the critical path, so it doesn't compete with
// the visible images or affect LCP.
function warmThemedImages(): () => void {
  let idleId: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    document
      .querySelectorAll<HTMLImageElement>("img.themed-light, img.themed-dark")
      .forEach((img) => {
        if (img.complete && img.naturalWidth) return; // already loaded
        img.loading = "eager";
        img.decode?.().catch(() => {});
      });
  };
  const schedule = () => {
    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(run, { timeout: 3000 });
    } else {
      timer = setTimeout(run, 1000);
    }
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (idleId !== undefined) window.cancelIdleCallback?.(idleId);
    if (timer !== undefined) clearTimeout(timer);
  };
}

export function ThemeManager() {
  const pathname = usePathname();
  useIsomorphicLayoutEffect(() => {
    applyStoredTheme();
  }, [pathname]);
  // With no saved choice, follow the device live: if the OS switches between
  // light and dark while the page is open, switch with it.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      try {
        if (!localStorage.getItem("theme"))
          switchTheme(applyStoredTheme);
      } catch {
        // ignore
      }
    };
    // Safari < 14 only has the older addListener API.
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener?.(onChange);
    return () => mq.removeListener?.(onChange);
  }, []);
  // Re-run per route: client navigation brings in a new post's images.
  useEffect(() => warmThemedImages(), [pathname]);
  return null;
}

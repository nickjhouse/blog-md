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
// off-theme one. The hidden one is display:none + loading="lazy", so the
// browser skips it until it's shown.
//
// - Post images stay that way until the reader shows they might switch theme:
//   pointing at, focusing or touching the theme toggle starts downloading the
//   hidden halves, so the switch is usually instant without every reader paying
//   for a second copy of every chart. (A switch with no warning, e.g. the OS
//   changing theme, just loads them then.)
// - The nav logo's hidden half is tiny and always on screen, so it's still
//   fetched once the page has loaded and the browser is idle, off the critical
//   path.
function warm(selector: string) {
  document.querySelectorAll<HTMLImageElement>(selector).forEach((img) => {
    if (img.complete && img.naturalWidth) return; // already loaded
    img.loading = "eager";
    img.decode?.().catch(() => {});
  });
}

const POST_HALVES = ".prose-content img.themed-light, .prose-content img.themed-dark";
const OTHER_HALVES =
  ":is(img.themed-light, img.themed-dark):not(.prose-content img)";

function warmThemedImages(): () => void {
  let idleId: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const runIdle = () => warm(OTHER_HALVES);
  const schedule = () => {
    if ("requestIdleCallback" in window) {
      idleId = window.requestIdleCallback(runIdle, { timeout: 3000 });
    } else {
      timer = setTimeout(runIdle, 1000);
    }
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });

  // Intent to switch: warm the post images' hidden halves.
  const onIntent = (e: Event) => {
    if (!(e.target as Element | null)?.closest?.("[data-theme-toggle]")) return;
    warm(POST_HALVES);
  };
  const events = ["pointerover", "focusin", "touchstart"] as const;
  events.forEach((t) => document.addEventListener(t, onIntent, { passive: true }));

  return () => {
    window.removeEventListener("load", schedule);
    events.forEach((t) => document.removeEventListener(t, onIntent));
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

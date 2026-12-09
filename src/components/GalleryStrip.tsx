"use client";

import { useEffect } from "react";

// Wires up the swipe-strip galleries built by the Markdown pipeline (see
// galleryNode in src/lib/image-figures.ts): prev/next buttons scroll one slide,
// the "2 / 5" counter follows the scroll position, and the buttons disable at
// the ends. Mounted once in the root layout and works by event delegation, so
// galleries in posts, pages and the editor preview need no per-gallery code.
//
// Swiping itself is plain CSS scroll-snap; the nav row stays hidden (CSS) until
// this adds `gallery-js` to <html>, so without JavaScript there are no dead
// buttons. Tapping a slide opens the full-screen viewer (ImageViewer).

function slides(track: Element): HTMLElement[] {
  return Array.from(track.children) as HTMLElement[];
}

// Index of the slide nearest the track's left edge (last when scrolled to the end).
export function currentIndex(track: HTMLElement): number {
  const items = slides(track);
  if (items.length === 0) return 0;
  if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) return items.length - 1;
  let best = 0;
  let bestDist = Infinity;
  items.forEach((el, i) => {
    const d = Math.abs(el.offsetLeft - track.scrollLeft);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

export function scrollToSlide(track: HTMLElement, index: number, smooth = true) {
  const items = slides(track);
  const el = items[Math.max(0, Math.min(items.length - 1, index))];
  if (!el) return;
  track.scrollTo({ left: el.offsetLeft, behavior: smooth ? "smooth" : "auto" });
}

function sync(gallery: Element) {
  const track = gallery.querySelector<HTMLElement>(".gallery-track");
  if (!track) return;
  const n = slides(track).length;
  const i = currentIndex(track);
  const count = gallery.querySelector(".gallery-count");
  const label = `${i + 1} / ${n}`;
  if (count && count.textContent !== label) count.textContent = label;
  const prev = gallery.querySelector<HTMLButtonElement>(".gallery-prev");
  const next = gallery.querySelector<HTMLButtonElement>(".gallery-next");
  if (prev) prev.disabled = i === 0;
  if (next) next.disabled = i === n - 1;
}

export function GalleryStrip() {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("gallery-js");

    const onClick = (e: MouseEvent) => {
      const btn = (e.target as Element | null)?.closest(".gallery-prev, .gallery-next");
      const gallery = btn?.closest(".gallery");
      const track = gallery?.querySelector<HTMLElement>(".gallery-track");
      if (!btn || !track) return;
      e.preventDefault();
      const d = btn.classList.contains("gallery-next") ? 1 : -1;
      scrollToSlide(track, currentIndex(track) + d);
    };

    // Scroll events don't bubble, so listen in the capture phase. Batched to
    // one update per frame.
    let frame = 0;
    const pending = new Set<Element>();
    const onScroll = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLElement) || !t.classList.contains("gallery-track")) return;
      const g = t.closest(".gallery");
      if (!g) return;
      pending.add(g);
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          pending.forEach(sync);
          pending.clear();
        });
    };

    // Initial state (and for galleries that appear later, e.g. the editor's
    // live preview): set the buttons' disabled state when they first show up.
    document.querySelectorAll(".gallery").forEach(sync);
    const observer = new MutationObserver((records) => {
      for (const r of records)
        r.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches(".gallery")) sync(node);
          node.querySelectorAll(".gallery").forEach(sync);
        });
    });
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener("click", onClick);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      html.classList.remove("gallery-js");
      document.removeEventListener("click", onClick);
      document.removeEventListener("scroll", onScroll, true);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}

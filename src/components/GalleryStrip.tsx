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

// Galleries saved before the swipe strip existed are `div.gallery > figure…`
// with no track or nav. Upgrade them in place to the current structure so old
// posts look right without a re-save.
function upgrade(gallery: Element) {
  if (gallery.querySelector(":scope > .gallery-track")) return;
  const figures = Array.from(gallery.querySelectorAll(":scope > figure"));
  if (figures.length === 0) return;
  const track = document.createElement("div");
  track.className = "gallery-track";
  figures.forEach((f) => track.appendChild(f));
  gallery.prepend(track);
  gallery.setAttribute("data-count", String(figures.length));
  if (figures.length >= 3 && !gallery.querySelector(".gallery-nav")) {
    const nav = document.createElement("div");
    nav.className = "gallery-nav";
    const count = document.createElement("span");
    count.className = "gallery-count";
    nav.appendChild(count);
    for (const [cls, label] of [
      ["gallery-prev", "Previous image"],
      ["gallery-next", "Next image"],
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.setAttribute("aria-label", label);
      nav.appendChild(b);
    }
    gallery.appendChild(nav);
  }
}

// Size every slide's box to the widest image in the gallery, so a strip of
// wide charts isn't letterboxed into a 3:2 box (CSS falls back to 3:2 until
// the images load). Clamped so one panorama or one tall photo can't make the
// strip absurd.
function fitRatio(gallery: Element) {
  let widest = 0;
  gallery.querySelectorAll<HTMLImageElement>(".gallery-track img").forEach((img) => {
    if (img.getClientRects().length === 0) return; // hidden half of a light/dark pair
    if (img.naturalWidth && img.naturalHeight)
      widest = Math.max(widest, img.naturalWidth / img.naturalHeight);
  });
  if (!widest) return;
  const r = Math.min(3.5, Math.max(0.8, widest)).toFixed(3);
  const el = gallery as HTMLElement;
  if (el.style.getPropertyValue("--gallery-ratio") !== r) el.style.setProperty("--gallery-ratio", r);
}

function prepare(gallery: Element) {
  upgrade(gallery);
  fitRatio(gallery);
  sync(gallery);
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
    document.querySelectorAll(".prose-content .gallery").forEach(prepare);

    // Re-fit when a gallery image finishes loading (load doesn't bubble).
    const onLoad = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLImageElement)) return;
      const g = t.closest(".gallery");
      if (g) fitRatio(g);
    };
    document.addEventListener("load", onLoad, true);
    const observer = new MutationObserver((records) => {
      for (const r of records)
        r.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches(".gallery")) prepare(node);
          node.querySelectorAll(".gallery").forEach(prepare);
        });
    });
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener("click", onClick);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      html.classList.remove("gallery-js");
      document.removeEventListener("click", onClick);
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("load", onLoad, true);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}

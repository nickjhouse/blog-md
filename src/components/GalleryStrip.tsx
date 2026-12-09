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
// buttons. With a mouse, the strip can also be dragged; a drag snaps to the
// next or previous slide and never opens the viewer. A plain click on a slide
// opens the full-screen viewer (ImageViewer).
//
// It also marks the current slide `is-active` (CSS shows only that slide's
// caption) and sets --gallery-caption-h to the tallest caption, so captions
// start on the same line on every slide.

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
  figures.forEach((f) => {
    f.classList.add("gallery-item");
    track.appendChild(f);
  });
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

// Give every caption in a gallery the height of the tallest one, so a caption
// that wraps to an extra line doesn't sit higher than its neighbours.
function fitCaptions(gallery: Element) {
  const el = gallery as HTMLElement;
  el.style.removeProperty("--gallery-caption-h");
  let tallest = 0;
  gallery.querySelectorAll("figcaption").forEach((c) => {
    tallest = Math.max(tallest, c.getBoundingClientRect().height);
  });
  if (tallest) el.style.setProperty("--gallery-caption-h", `${Math.ceil(tallest)}px`);
}

function prepare(gallery: Element) {
  upgrade(gallery);
  fitCaptions(gallery);
  sync(gallery);
}

function sync(gallery: Element) {
  const track = gallery.querySelector<HTMLElement>(".gallery-track");
  if (!track) return;
  const items = slides(track);
  const n = items.length;
  const i = currentIndex(track);
  items.forEach((el, j) => {
    if (el.classList.contains("is-active") !== (i === j)) el.classList.toggle("is-active", i === j);
  });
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

    // Captions rewrap when the column width changes, or once web fonts load.
    const refit = () => document.querySelectorAll(".prose-content .gallery").forEach(fitCaptions);
    window.addEventListener("resize", refit);
    document.fonts?.ready.then(refit);

    // Mouse drag. Touch and trackpads already scroll the strip natively.
    let drag: { track: HTMLElement; x: number; left: number; start: number; moved: boolean } | null = null;
    let swallowClick = false;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const track = (e.target as Element | null)?.closest<HTMLElement>(".gallery-track");
      if (!track || track.scrollWidth <= track.clientWidth) return;
      drag = { track, x: e.clientX, left: track.scrollLeft, start: currentIndex(track), moved: false };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) {
        drag.moved = true;
        drag.track.classList.add("is-dragging");
      }
      if (drag.moved) drag.track.scrollLeft = drag.left - dx;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!drag) return;
      const { track, x, start, moved } = drag;
      drag = null;
      if (!moved) return;
      // The click that follows this mouseup must not open the viewer.
      swallowClick = true;
      setTimeout(() => (swallowClick = false), 0);
      const dx = e.clientX - x;
      scrollToSlide(track, start + (dx < -40 ? 1 : dx > 40 ? -1 : 0));
      // Restore scroll-snap once the smooth scroll has settled.
      setTimeout(() => track.classList.remove("is-dragging"), 400);
    };
    const onClickCapture = (e: MouseEvent) => {
      if (swallowClick && (e.target as Element | null)?.closest(".gallery-track")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // Stop the browser's native image drag, which would hijack the gesture.
    const onDragStart = (e: DragEvent) => {
      if ((e.target as Element | null)?.closest(".gallery-track")) e.preventDefault();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerUp);
    document.addEventListener("click", onClickCapture, true);
    document.addEventListener("dragstart", onDragStart);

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
      window.removeEventListener("resize", refit);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerUp);
      document.removeEventListener("click", onClickCapture, true);
      document.removeEventListener("dragstart", onDragStart);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}

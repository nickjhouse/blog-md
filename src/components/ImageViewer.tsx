"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useModalA11y } from "@/lib/use-modal-a11y";
import { splitCaption } from "@/lib/image-figures";
import { scrollToSlide } from "@/components/GalleryStrip";

// Full-screen image viewer for post and page bodies. Mounted once in the root
// layout; listens for clicks on images inside `.prose-content` (the Markdown
// body on posts, pages and the editor preview), so the server-rendered HTML
// needs no per-image JavaScript.
//
//   • Any body image opens on tap/click — mainly so charts whose labels are tiny
//     in the 736px column can be read full screen.
//   • Images in a `:::gallery` open as a set, with prev/next, arrow keys and
//     swipe. The picture follows the finger (or mouse) while dragging, and the
//     next one slides in from the side it came from.
//   • Zoom: pinch, ctrl/⌘+scroll or plain scroll, double-tap/double-click, or
//     the +/− buttons; drag (or two-finger swipe on a trackpad) to pan when
//     zoomed. A sideways two-finger trackpad swipe at 1× changes picture.
//
// Images the author wrapped in their own link keep navigating to that link.
// Light/dark pairs open whichever half is showing.

type Item = {
  src: string;
  alt: string;
  caption: string;
  credit: string;
  fill: boolean; // stretch to the viewport (charts, big photos) vs natural size
};

const MIN = 1;
const MAX = 8;

function visibleImg(root: Element): HTMLImageElement | null {
  const imgs = root instanceof HTMLImageElement ? [root] : Array.from(root.querySelectorAll("img"));
  return imgs.find((i) => i.getClientRects().length > 0) ?? imgs[0] ?? null;
}

function itemFor(trigger: Element): Item | null {
  const img = visibleImg(trigger);
  if (!img) return null;
  const src = img.currentSrc || img.src;
  if (!src) return null;
  let caption = "";
  let credit = "";
  const fig = trigger.closest("figure");
  const cap = fig?.querySelector("figcaption");
  if (cap) {
    const c = cap.querySelector(".credit");
    credit = c?.textContent?.trim() ?? "";
    caption = Array.from(cap.childNodes)
      .filter((n) => n !== c)
      .map((n) => n.textContent ?? "")
      .join("")
      .trim();
  } else if (img.title) {
    ({ caption, credit } = splitCaption(img.title));
  }
  const isSvg = /\.svg(?:$|[?#])/i.test(src);
  return {
    src,
    alt: img.alt,
    caption,
    credit,
    fill: isSvg || img.naturalWidth >= 800,
  };
}

export function ImageViewer() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [index, setIndex] = useState(0);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  // Horizontal offset while dragging between gallery images at 1×.
  const [dragX, setDragX] = useState<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  // Direction of the last move (1 = next, -1 = previous), so the new picture
  // slides in from that side. 0 = no animation (e.g. when opening).
  const slideDir = useRef(0);
  // The gallery strip the viewer was opened from, so closing can leave the
  // strip on the photo the reader last looked at.
  const galleryRef = useRef<Element | null>(null);
  const indexRef = useRef(0);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);
  const close = useCallback(() => {
    const track = galleryRef.current?.querySelector<HTMLElement>(".gallery-track");
    if (track) {
      // After the dialog's focus restore (which would scroll the strip back to
      // the photo that opened it): focus the photo last viewed instead, and
      // show it.
      const i = indexRef.current;
      setTimeout(() => {
        track.querySelectorAll<HTMLElement>("a.img-zoom")[i]?.focus({ preventScroll: true });
        scrollToSlide(track, i, false);
      }, 0);
    }
    galleryRef.current = null;
    setItems(null);
  }, []);
  const dialogRef = useModalA11y(items !== null, close);

  // Open on clicks inside a Markdown body.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab etc.
      const target = e.target as Element | null;
      if (!target?.closest(".prose-content")) return;
      // Built by the Markdown pipeline (figures, galleries, inline images)…
      let trigger: Element | null = target.closest("a.img-zoom");
      // …or a bare <img> in a post saved before that existed.
      if (!trigger && target instanceof HTMLImageElement && !target.closest("a")) {
        trigger = target;
      }
      if (!trigger) return;
      const gallery = trigger.closest(".gallery");
      const triggers = gallery
        ? Array.from(gallery.querySelectorAll("a.img-zoom"))
        : [trigger];
      const list = triggers.map(itemFor);
      const start = triggers.indexOf(trigger);
      if (!list[start]) return;
      e.preventDefault();
      const kept = list.filter((i): i is Item => i !== null);
      galleryRef.current = gallery;
      setItems(kept);
      setIndex(kept.indexOf(list[start]!));
      setView({ s: 1, x: 0, y: 0 });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Lock page scroll while open.
  useEffect(() => {
    if (!items) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, [items]);

  const count = items?.length ?? 0;
  const go = useCallback(
    (d: number) => {
      if (count < 2) return;
      slideDir.current = d;
      setIndex((i) => (i + d + count) % count);
      setView({ s: 1, x: 0, y: 0 });
    },
    [count],
  );

  // Slide the new picture in after a move. (The <img> is keyed by src, so it's
  // a fresh element each time.)
  useEffect(() => {
    const d = slideDir.current;
    slideDir.current = 0;
    const img = imgRef.current;
    if (!d || !img || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    img.animate(
      [
        { transform: `translateX(${d * 35}%)`, opacity: 0 },
        { transform: "translateX(0)", opacity: 1 },
      ],
      { duration: 280, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
    );
  }, [index]);

  // Zoom to scale `s`, keeping the point (px, py) — relative to the stage's
  // centre — fixed on screen.
  const zoomTo = useCallback((s: number, px = 0, py = 0) => {
    setView((v) => {
      const ns = Math.min(MAX, Math.max(MIN, s));
      if (ns === MIN) return { s: 1, x: 0, y: 0 };
      const k = ns / v.s;
      return { s: ns, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
    });
  }, []);

  const centreOffset = (clientX: number, clientY: number) => {
    const r = stageRef.current!.getBoundingClientRect();
    return [clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2)] as const;
  };

  // Keyboard: arrows, +/−, 0. (Escape and Tab are handled by useModalA11y.)
  useEffect(() => {
    if (!items) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "+" || e.key === "=") setView((v) => ({ ...v, s: Math.min(MAX, v.s * 1.5) }));
      else if (e.key === "-") zoomTo(view.s / 1.5);
      else if (e.key === "0") setView({ s: 1, x: 0, y: 0 });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, go, zoomTo, view.s]);

  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // Wheel / trackpad (non-passive, so the page behind never scrolls).
  //
  //   • Pinch on a trackpad arrives as a wheel event with ctrlKey set (Chrome,
  //     Firefox, Edge), the same as ctrl/⌘+scroll: zoom.
  //   • A two-finger sideways swipe arrives as wheel events with deltaX. At 1×
  //     in a gallery that moves one picture per swipe; when zoomed in it pans.
  //   • Plain vertical scroll (mouse wheel) zooms, as before.
  //
  // Wheel events come in bursts, with momentum events trailing on after the
  // fingers lift. A burst is one gesture: its axis is fixed by its first
  // events, and it can move at most one picture. A pause of WHEEL_GAP ms ends
  // the burst. macOS momentum runs on for a second or more, so a quick second
  // swipe usually starts before that pause. It is spotted instead by the
  // deltas: momentum fades to a slow tail, so a swipe's worth of clearly faster
  // events after several slow ones (or a firm turn the other way) means the
  // fingers are swiping again.
  // Speed wobbles while the fingers are still moving must not count, so this
  // only applies a little while after the last move (SWIPE_COOLDOWN).
  const wheel = useRef({
    t: 0,
    axis: null as "x" | "y" | null,
    acc: 0,
    done: false,
    dir: 0, // direction of the move this burst made
    movedAt: 0, // when it made it
    peak: 0, // largest |deltaX| since the move
    lowRun: 0, // consecutive slow events (the fading tail) just before this one
    lowMax: 0, // largest |deltaX| in that run
    fresh: 0, // travel since the tail of events clearly faster than it
  });

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !items) return;
    const WHEEL_GAP = 180;
    const SWIPE = 40; // px of sideways travel that counts as a swipe
    const SWIPE_COOLDOWN = 300; // ms after a move before a new swipe can count
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Lines/pages (some mice) → roughly pixels.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      const w = wheel.current;
      const now = e.timeStamp || performance.now();
      const reset = () => Object.assign(w, { acc: 0, done: false, peak: 0, lowRun: 0, lowMax: 0, fresh: 0 });
      if (now - w.t > WHEEL_GAP) {
        w.axis = null;
        reset();
      }
      w.t = now;

      const zoomBy = (delta: number) => {
        const [px, py] = centreOffset(e.clientX, e.clientY);
        setView((v) => {
          const ns = Math.min(MAX, Math.max(MIN, v.s * Math.exp(-delta * 0.002)));
          if (ns === MIN) return { s: 1, x: 0, y: 0 };
          const k = ns / v.s;
          return { s: ns, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
        });
      };

      if (e.ctrlKey) {
        zoomBy(dy); // pinch, or ctrl/⌘+scroll
        return;
      }

      if (!w.axis && Math.abs(dx) + Math.abs(dy) > 0.5) {
        w.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }

      if (w.axis === "x") {
        if (viewRef.current.s > 1) {
          setView((v) => ({ s: v.s, x: v.x - dx, y: v.y - dy }));
          return;
        }
        const ax = Math.abs(dx);
        if (w.done) {
          w.peak = Math.max(w.peak, ax);
          const settled = now - w.movedAt >= SWIPE_COOLDOWN;
          const reversed = settled && Math.sign(dx) === -w.dir && ax > 8;
          const armed = settled && w.lowRun >= 4;
          let carry = 0; // travel the new swipe has already made
          if (armed && Math.sign(dx) === w.dir && ax >= w.lowMax * 1.5 + 4) {
            w.fresh += ax;
            if (w.fresh < SWIPE) return;
            carry = w.dir * (w.fresh - ax);
          } else if (!reversed) {
            if (ax <= Math.max(w.peak * 0.35, 3)) {
              w.lowRun++;
              w.lowMax = Math.max(w.lowMax, ax);
            } else if (!armed) {
              // Still fast: the fingers (or early momentum) are still going.
              // (Once armed, an in-between event is a new swipe speeding up.)
              w.lowRun = 0;
              w.lowMax = 0;
            }
            return;
          }
          reset(); // a new swipe: count it from here
          w.acc = carry;
        }
        w.acc += dx;
        if (Math.abs(w.acc) >= SWIPE) {
          w.done = true;
          w.dir = Math.sign(w.acc);
          w.movedAt = now;
          go(w.dir);
        }
        return;
      }

      if (w.axis === "y") zoomBy(dy);
    };
    // Safari reports trackpad pinch as gesture events instead of ctrl+wheel.
    let gestureStart = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStart = viewRef.current.s;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      const [px, py] = centreOffset(g.clientX, g.clientY);
      zoomTo(gestureStart * g.scale, px, py);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("gesturestart", onGestureStart);
    stage.addEventListener("gesturechange", onGestureChange);
    return () => {
      stage.removeEventListener("wheel", onWheel);
      stage.removeEventListener("gesturestart", onGestureStart);
      stage.removeEventListener("gesturechange", onGestureChange);
    };
  }, [items, go, zoomTo]);

  // Pointer gestures: pan (one finger/mouse when zoomed), pinch (two fingers),
  // swipe (one finger at 1×, galleries), double-tap to zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    startX: number;
    startY: number;
    view: { s: number; x: number; y: number };
    dist?: number;
    mid?: readonly [number, number];
    moved: boolean;
  } | null>(null);
  const lastTap = useRef(0);

  // Whether a point is on the visible picture. The <img> box can be larger
  // than the picture (object-fit: contain letterboxes it), so work out the
  // drawn area from the natural size.
  function onPicture(x: number, y: number): boolean {
    const img = stageRef.current?.querySelector("img");
    if (!img) return false;
    const r = img.getBoundingClientRect();
    const nw = img.naturalWidth || r.width;
    const nh = img.naturalHeight || r.height;
    const k = Math.min(r.width / nw, r.height / nh);
    const w = nw * k;
    const h = nh * k;
    const left = r.left + (r.width - w) / 2;
    const top = r.top + (r.height - h) / 2;
    return x >= left && x <= left + w && y >= top && y <= top + h;
  }

  function onPointerDown(e: React.PointerEvent) {
    if ((e.target as Element).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      const [a, b] = pts;
      gesture.current = {
        startX: 0,
        startY: 0,
        view,
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        mid: centreOffset((a.x + b.x) / 2, (a.y + b.y) / 2),
        moved: true,
      };
    } else if (pts.length === 1) {
      gesture.current = { startX: e.clientX, startY: e.clientY, view, moved: false };
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    if (pts.length === 2 && g.dist && g.mid) {
      const [a, b] = pts;
      const ns = Math.min(MAX, Math.max(MIN, (g.view.s * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist));
      const k = ns / g.view.s;
      const [mx, my] = centreOffset((a.x + b.x) / 2, (a.y + b.y) / 2);
      // Scale about the starting midpoint, then follow the fingers' drift.
      setView({
        s: ns,
        x: g.mid[0] - (g.mid[0] - g.view.x) * k + (mx - g.mid[0]),
        y: g.mid[1] - (g.mid[1] - g.view.y) * k + (my - g.mid[1]),
      });
      return;
    }
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
    if (g.view.s > 1) setView({ s: g.view.s, x: g.view.x + dx, y: g.view.y + dy });
    else if (count > 1 && g.moved && Math.abs(dx) > Math.abs(dy)) setDragX(dx);
  }

  function onPointerUp(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0) {
      // Pinch ended with one finger still down: continue as a pan from here.
      const [p] = [...pointers.current.values()];
      gesture.current = { startX: p.x, startY: p.y, view, moved: true };
      return;
    }
    gesture.current = null;
    setDragX(null);
    if (!g) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (g.moved) {
      if (g.view.s === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        go(dx < 0 ? 1 : -1);
      } else if (g.view.s === 1 && dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) {
        close(); // swipe down to dismiss
      }
      return;
    }
    // A tap. Two within 300ms = double-tap: toggle zoom at that point.
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      const [px, py] = centreOffset(e.clientX, e.clientY);
      if (view.s > 1) setView({ s: 1, x: 0, y: 0 });
      else zoomTo(2.5, px, py);
      return;
    }
    lastTap.current = now;
    // A single tap on the backdrop (not the picture itself) at 1× closes.
    if (view.s === 1 && !onPicture(e.clientX, e.clientY)) {
      const t = now;
      setTimeout(() => {
        if (lastTap.current === t) close();
      }, 300);
    }
  }

  if (!items) return null;
  const item = items[index];
  if (!item) return null;
  const btn =
    "flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-white";

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={item.alt ? `Image: ${item.alt}` : "Image viewer"}
      className="fixed inset-0 z-100 flex flex-col bg-black/95 text-white outline-hidden"
    >
      <div className="absolute right-3 top-3 z-10 flex items-center gap-2">
        {count > 1 ? (
          <span className="mr-1 rounded-full bg-black/55 px-3 py-1 text-sm tabular-nums" aria-live="polite">
            {index + 1} / {count}
          </span>
        ) : null}
        <button type="button" className={btn} onClick={() => zoomTo(view.s / 1.5)} aria-label="Zoom out" disabled={view.s <= 1}>
          <span aria-hidden="true" className="text-xl leading-none">−</span>
        </button>
        <button type="button" className={btn} onClick={() => zoomTo(view.s * 1.5)} aria-label="Zoom in" disabled={view.s >= MAX}>
          <span aria-hidden="true" className="text-xl leading-none">+</span>
        </button>
        <button type="button" className={btn} onClick={close} aria-label="Close">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
            <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>

      <div
        ref={stageRef}
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          // Mouse double-click (touch double-tap is handled in onPointerUp).
          if ((e.target as Element).closest("button")) return;
          e.preventDefault();
        }}
        style={{ cursor: view.s > 1 ? "grab" : "zoom-in" }}
      >
        <div
          // Keyed by image: after a swipe the new picture starts fresh at 0
          // (and slides in), while a short drag springs back.
          key={item.src}
          className="absolute inset-0 flex items-center justify-center p-2 sm:p-6"
          style={
            dragX === null
              ? { transition: "transform 220ms ease, opacity 220ms ease" }
              : { transform: `translateX(${dragX}px)`, opacity: 1 - Math.min(0.5, Math.abs(dragX) / 800) }
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            key={item.src}
            src={item.src}
            alt={item.alt}
            draggable={false}
            className={item.fill ? "h-full w-full object-contain" : "max-h-full max-w-full object-contain"}
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`,
              transformOrigin: "center",
            }}
          />
        </div>
        {count > 1 ? (
          <>
            <button type="button" className={`${btn} absolute left-3 top-1/2 -translate-y-1/2`} onClick={() => go(-1)} aria-label="Previous image">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                <path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
              </svg>
            </button>
            <button type="button" className={`${btn} absolute right-3 top-1/2 -translate-y-1/2`} onClick={() => go(1)} aria-label="Next image">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                <path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
              </svg>
            </button>
          </>
        ) : null}
      </div>

      {item.caption || item.credit ? (
        <div className="shrink-0 px-4 pb-4 pt-2 text-center font-sans text-sm">
          {item.caption ? <span className="text-white/90">{item.caption}</span> : null}
          {item.credit ? (
            <span className="mt-0.5 block text-xs text-white/60">{item.credit}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

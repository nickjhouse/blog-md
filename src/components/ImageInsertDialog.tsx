"use client";

import { useEffect, useRef, useState } from "react";
import { useModalA11y } from "@/lib/use-modal-a11y";
import { isSvgUrl, loadSvgMeta, type SvgMeta } from "@/lib/svg-meta";
import {
  galleryMarkdown,
  imageMarkdown,
  type ImageSpec,
} from "@/lib/image-figures";

// Step two of "Insert image" / "Insert gallery" in the post editor: after the
// picker returns the image(s), fill in alt text, caption and photo credit, then
// insert the Markdown. Galleries can also be reordered, trimmed, extended and
// given light/dark versions per image. The Markdown it writes is standard (see
// src/lib/image-figures.ts), so authors can edit it by hand afterwards.
//
// SVGs describe themselves: alt text is pre-filled from the file's accessibility
// text, <desc> or <title>, the caption from dc:description in its metadata, and
// a source credit in its metadata is offered behind a checkbox,
// off by default (src/lib/svg-meta.ts). For a light/dark pair, the light file's
// values are used.

export type InsertDraft = { kind: "image" | "gallery"; items: ImageSpec[] };

const input =
  "w-full rounded-md border border-(--border) bg-transparent px-2.5 py-1.5 text-sm outline-hidden focus:border-(--border-strong)";
const smallBtn =
  "rounded-sm px-1.5 py-0.5 text-xs text-(--muted) hover:bg-(--hover) hover:text-(--foreground) disabled:opacity-40";

export function ImageInsertDialog({
  draft,
  onChange,
  onAddMore,
  onPickDark,
  onInsert,
  onClose,
}: {
  draft: InsertDraft;
  onChange: (items: ImageSpec[]) => void;
  onAddMore: () => void;
  onPickDark: (index: number) => void;
  onInsert: (markdown: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useModalA11y(true, onClose);
  const { kind, items } = draft;
  const gallery = kind === "gallery";

  // Metadata read from each SVG, by its (light) URL. Looked up once per URL, so
  // clearing a pre-filled alt doesn't bring it back.
  const [fileMeta, setFileMeta] = useState<Record<string, SvgMeta>>({});
  const looked = useRef(new Set<string>());
  const latest = useRef({ items, onChange });
  useEffect(() => {
    latest.current = { items, onChange };
  });
  useEffect(() => {
    for (const it of items) {
      const url = it.url;
      if (looked.current.has(url) || !isSvgUrl(url)) continue;
      looked.current.add(url);
      loadSvgMeta(url).then((meta) => {
        if (!meta || (!meta.alt && !meta.caption && !meta.credit)) return;
        setFileMeta((m) => ({ ...m, [url]: meta }));
        const { items: now, onChange: change } = latest.current;
        // Fill only empty fields: alt and caption, never the credit (opt-in).
        const fill = (x: ImageSpec): ImageSpec =>
          x.url !== url
            ? x
            : {
                ...x,
                alt: x.alt || meta.alt || x.alt,
                caption: x.caption || meta.caption || x.caption,
              };
        if (now.some((x) => x.url === url && ((!x.alt && meta.alt) || (!x.caption && meta.caption)))) {
          const next = now.map(fill);
          change(next);
          // Several lookups can finish before the next render (a gallery
          // uploads several files at once). Keep the newest list here so each
          // fill builds on the last instead of overwriting it.
          latest.current = { ...latest.current, items: next };
        }
      });
    }
  }, [items]);

  const update = (i: number, patch: Partial<ImageSpec>) =>
    onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const move = (i: number, d: number) => {
    const next = [...items];
    const [it] = next.splice(i, 1);
    next.splice(i + d, 0, it);
    onChange(next);
  };

  const markdown =
    items.length === 0
      ? ""
      : gallery
        ? galleryMarkdown(items)
        : imageMarkdown(items[0]);

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={gallery ? "Gallery details" : "Image details"}
    >
      <div className="mt-10 w-full max-w-2xl rounded-xl border border-(--border) bg-(--surface) p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">
            {gallery
              ? `Gallery · ${items.length} image${items.length === 1 ? "" : "s"}`
              : "Image details"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-(--muted) hover:underline"
          >
            Cancel
          </button>
        </div>
        <p className="mt-1 text-xs text-(--muted)">
          Alt text describes the image for screen readers. The caption shows
          under the image, and
          the credit shows smaller under it. A plain name in Credit is shown as “Photo: Name”. All three are optional.
        </p>

        <ol className="mt-4 space-y-4">
          {items.map((it, i) => (
            <li
              key={`${it.url}-${i}`}
              className="flex gap-3 border-b border-(--border) pb-4 last:border-b-0"
            >
              <div className="w-24 shrink-0 space-y-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={it.url}
                  alt=""
                  className="aspect-square w-24 rounded-md bg-(--hover) object-cover"
                />
                {it.dark ? (
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={it.dark}
                      alt=""
                      className="aspect-square w-24 rounded-md bg-neutral-900 object-cover"
                    />
                    <span className="absolute left-1 top-1 rounded-sm bg-black/65 px-1 text-[10px] text-white">
                      Dark
                    </span>
                  </div>
                ) : null}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <label className="flex items-center gap-2">
                  <span className="w-14 shrink-0 text-xs text-(--muted)">Alt text</span>
                  <input
                    className={input}
                    value={it.alt ?? ""}
                    onChange={(e) => update(i, { alt: e.target.value })}
                    placeholder="Describe the image (leave empty if decorative)"
                    aria-label={`Alt text for image ${i + 1}`}
                  />
                </label>
                {it.alt && it.alt === fileMeta[it.url]?.alt ? (
                  <p className="pl-16 text-xs text-(--muted)">
                    Filled in from the SVG’s description. Edit as needed.
                  </p>
                ) : null}
                <label className="flex items-center gap-2">
                  <span className="w-14 shrink-0 text-xs text-(--muted)">Caption</span>
                  <input
                    className={input}
                    value={it.caption ?? ""}
                    onChange={(e) => update(i, { caption: e.target.value })}
                    placeholder="What the reader should notice (optional)"
                    aria-label={`Caption for image ${i + 1}`}
                  />
                </label>
                {it.caption && it.caption === fileMeta[it.url]?.caption ? (
                  <p className="pl-16 text-xs text-(--muted)">
                    Filled in from the SVG’s metadata. Edit as needed.
                  </p>
                ) : null}
                <label className="flex items-center gap-2">
                  <span className="w-14 shrink-0 text-xs text-(--muted)">Credit</span>
                  <input
                    className={input}
                    value={it.credit ?? ""}
                    onChange={(e) => update(i, { credit: e.target.value })}
                    placeholder="Who took or owns it (optional)"
                    aria-label={`Photo credit for image ${i + 1}`}
                  />
                </label>
                {fileMeta[it.url]?.credit ? (
                  <label className="flex items-start gap-2 pl-16 text-xs text-(--muted)">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={it.credit === fileMeta[it.url].credit}
                      onChange={(e) =>
                        update(i, { credit: e.target.checked ? fileMeta[it.url].credit : "" })
                      }
                    />
                    <span>
                      Use the credit from the file: “{fileMeta[it.url].credit}”
                    </span>
                  </label>
                ) : null}
                <div className="flex flex-wrap items-center gap-1">
                  {it.dark ? (
                    <button
                      type="button"
                      className={smallBtn}
                      onClick={() => update(i, { dark: undefined })}
                    >
                      Remove dark version
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={smallBtn}
                      onClick={() => onPickDark(i)}
                    >
                      Add dark-mode version
                    </button>
                  )}
                  {gallery ? (
                    <>
                      <button
                        type="button"
                        className={smallBtn}
                        onClick={() => move(i, -1)}
                        disabled={i === 0}
                        aria-label={`Move image ${i + 1} earlier`}
                      >
                        ↑ Earlier
                      </button>
                      <button
                        type="button"
                        className={smallBtn}
                        onClick={() => move(i, 1)}
                        disabled={i === items.length - 1}
                        aria-label={`Move image ${i + 1} later`}
                      >
                        ↓ Later
                      </button>
                      <button
                        type="button"
                        className={`${smallBtn} text-(--danger)!`}
                        onClick={() => onChange(items.filter((_, j) => j !== i))}
                      >
                        Remove
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>

        {markdown ? (
          <details className="mt-3 text-xs text-(--muted)">
            <summary className="cursor-pointer select-none">Markdown</summary>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-(--hover) p-2 font-mono">
              {markdown}
            </pre>
          </details>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onInsert(markdown)}
            disabled={!markdown}
            className="rounded-md bg-(--button-bg) px-4 py-2 text-sm font-medium text-(--button-fg) disabled:opacity-50"
          >
            {gallery ? "Insert gallery" : "Insert image"}
          </button>
          {gallery ? (
            <button
              type="button"
              onClick={onAddMore}
              className="rounded-md border border-(--border-strong) px-3 py-2 text-sm"
            >
              Add more images
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

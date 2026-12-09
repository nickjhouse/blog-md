"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { CoverCropper } from "@/components/CoverCropper";
import { uploadImage } from "@/lib/upload-image";
import { pairByName } from "@/lib/themed-image";
import { displayName, findPartner } from "@/lib/media-name";
import { useModalA11y } from "@/lib/use-modal-a11y";

export type MediaItem = {
  path: string;
  url: string;
  size_bytes: number | null;
  content_type: string | null;
  alt: string | null;
  created_at: string | null;
  used: number;
};

type UsedInPost = { id: string; title: string; slug: string };

type CropPreset = { aspect: number; outWidth: number; title: string };

type Props = {
  mode: "pick" | "manage";
  onSelect?: (url: string) => void;
  // Pick mode only: when set, the picker can also return a light/dark pair —
  // upload two files named like `map-light.svg` + `map-dark.svg` at once, or
  // use "Light + dark pair" to click two existing images.
  onSelectPair?: (lightUrl: string, darkUrl: string) => void;
  // When set, uploads are cropped to this preset first (cover / OG).
  crop?: CropPreset;
  // Pick mode only: choose several images (a gallery). Clicking toggles an
  // image in or out of the selection, uploads join it, and "Add" returns them
  // in the order picked. Uploaded files named like `x-light.png` + `x-dark.png`
  // come back as one light/dark item.
  onSelectMany?: (items: PickedImage[]) => void;
};

export type PickedImage = { url: string; dark?: string };

function formatBytes(n: number | null): string {
  if (!n) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// Shared media grid. `pick` mode selects an image (and can upload); `manage`
// mode (the /admin/media page) adds delete + an unused-only filter.
export function MediaBrowser({
  mode,
  onSelect,
  onSelectPair,
  crop,
  onSelectMany,
}: Props) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [orphansOnly, setOrphansOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [batch, setBatch] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [usageModal, setUsageModal] = useState<{
    path: string;
    posts: UsedInPost[] | null;
  } | null>(null);
  const usageDialogRef = useModalA11y(usageModal !== null, () =>
    setUsageModal(null),
  );
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const multi = mode === "pick" && !!onSelectMany && !crop;
  const canPair = mode === "pick" && !!onSelectPair && !crop && !multi;
  // Multi-pick selection, in pick order. `dark` is set for uploaded pairs.
  const [picks, setPicks] = useState<PickedImage[]>([]);
  // "Light + dark pair" picking: null = off; { light: null } = waiting for the
  // light image; { light: item } = waiting for the dark one.
  const [pairing, setPairing] = useState<{ light: MediaItem | null } | null>(
    null,
  );

  const loadPage = useCallback(async (nextOffset: number) => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/admin/media?limit=60&offset=${nextOffset}`);
    const json = (await res.json().catch(() => ({}))) as {
      items?: MediaItem[];
      hasMore?: boolean;
      error?: string;
    };
    setLoading(false);
    if (!res.ok) {
      setError(json.error ?? "Couldn’t load media.");
      return;
    }
    setItems((prev) =>
      nextOffset === 0 ? (json.items ?? []) : [...prev, ...(json.items ?? [])],
    );
    if (nextOffset === 0) setSelected(new Set());
    setOffset(nextOffset);
    setHasMore(!!json.hasMore);
  }, []);

  const loadOrphans = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetch(`/api/admin/media?orphans=1`);
    const json = (await res.json().catch(() => ({}))) as {
      items?: MediaItem[];
      error?: string;
    };
    setLoading(false);
    if (!res.ok) {
      setError(json.error ?? "Couldn’t load media.");
      return;
    }
    setItems(json.items ?? []);
    setSelected(new Set());
    setHasMore(false);
  }, []);

  useEffect(() => {
    if (orphansOnly) loadOrphans();
    else loadPage(0);
  }, [orphansOnly, loadOrphans, loadPage]);

  // Upload one file and prepend it to the grid; returns an error message or null.
  // `select: false` skips the pick-mode auto-select (used by pair uploads).
  async function putOne(
    file: File,
    select = true,
  ): Promise<{ url: string; error: null } | { url: null; error: string }> {
    try {
      const { url, path, alt } = await uploadImage(file);
      setItems((prev) => [
        {
          path,
          url,
          size_bytes: file.size,
          content_type: file.type,
          alt,
          created_at: new Date().toISOString(),
          used: 0,
        },
        ...prev,
      ]);
      if (mode === "pick" && select) onSelect?.(url);
      return { url, error: null };
    } catch (e) {
      return {
        url: null,
        error: e instanceof Error ? e.message : "Upload failed.",
      };
    }
  }

  // Single-file path: pick mode and the cropped cover/OG result.
  async function doUpload(file: File) {
    setUploading(true);
    setError(null);
    const { error: err } = await putOne(file);
    if (err) setError(err);
    setUploading(false);
  }

  // Pick mode with two files chosen at once: if they're named as a light/dark
  // pair, upload both and return them together. Light first, so a failed dark
  // upload leaves the light one in the library to retry from.
  async function uploadPicked(files: File[]) {
    if (files.length === 1) return onFile(files[0]);
    const pair =
      files.length === 2 ? pairByName(files[0].name, files[1].name) : null;
    if (!pair) {
      setError(
        "Choose one image, or two named as a pair, like map-light.svg and map-dark.svg.",
      );
      return;
    }
    setUploading(true);
    setError(null);
    const light = await putOne(files[pair.light], false);
    const dark = light.url ? await putOne(files[pair.dark], false) : null;
    setUploading(false);
    if (light.url && dark?.url) onSelectPair?.(light.url, dark.url);
    else setError(light.error ?? dark?.error ?? "Upload failed.");
  }

  // Multi-pick upload: pair up -light/-dark files by name, upload sequentially
  // (light before dark) with a running count, and add each result to the
  // selection rather than closing the picker.
  async function uploadForMulti(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    const groups: { light: File; dark?: File }[] = [];
    const used = new Set<number>();
    images.forEach((f, i) => {
      if (used.has(i)) return;
      for (let j = i + 1; j < images.length; j++) {
        if (used.has(j)) continue;
        const pair = pairByName(f.name, images[j].name);
        if (pair) {
          const two = [f, images[j]];
          groups.push({ light: two[pair.light], dark: two[pair.dark] });
          used.add(i).add(j);
          return;
        }
      }
      used.add(i);
      groups.push({ light: f });
    });
    setError(null);
    const total = images.length;
    let done = 0;
    let failed = 0;
    setBatch({ done, total });
    for (const g of groups) {
      const light = await putOne(g.light, false);
      done += 1;
      setBatch({ done, total });
      let dark: string | undefined;
      if (g.dark) {
        if (light.url) {
          const d = await putOne(g.dark, false);
          if (d.url) dark = d.url;
          else failed += 1;
        } else failed += 1;
        done += 1;
        setBatch({ done, total });
      }
      if (light.url) {
        const url = light.url;
        setPicks((prev) => [...prev, dark ? { url, dark } : { url }]);
      } else failed += 1;
    }
    setBatch(null);
    if (failed > 0)
      setError(`${failed} of ${total} upload${total === 1 ? "" : "s"} failed.`);
  }

  // The pick an item belongs to, as its light image or its dark version.
  const pickOf = (item: MediaItem) =>
    picks.findIndex((p) => p.url === item.url || p.dark === item.url);

  // A library file's light/dark partner, matched by name ("map-light-…" and
  // "map-dark-…"; see media-name.ts). Files from before readable names have none.
  function partnerOf(item: MediaItem): { light: MediaItem; dark: MediaItem } | null {
    const pair = findPartner(item.path, items.map((i) => i.path));
    if (!pair) return null;
    const light = items.find((i) => i.path === pair.light);
    const dark = items.find((i) => i.path === pair.dark);
    return light && dark ? { light, dark } : null;
  }

  // Multi-pick. Clicking a picked image (light or dark half) removes its whole
  // entry. A file named as half of a pair brings its partner along. For other
  // files, "Light + dark pairs" mode pairs them by hand: the first click picks
  // the light version and the next one its dark version.
  function togglePick(item: MediaItem) {
    if (pickOf(item) !== -1) {
      setPicks((prev) => prev.filter((p) => p.url !== item.url && p.dark !== item.url));
      if (pairing?.light) setPairing({ light: null });
      return;
    }
    if (!pairing) {
      const pair = partnerOf(item);
      if (pair && pickOf(pair.light) === -1 && pickOf(pair.dark) === -1)
        return setPicks((prev) => [...prev, { url: pair.light.url, dark: pair.dark.url }]);
      return setPicks((prev) => [...prev, { url: item.url }]);
    }
    if (!pairing.light) return setPairing({ light: item });
    if (pairing.light.path === item.path) return setPairing({ light: null });
    const light = pairing.light.url;
    setPicks((prev) => [...prev, { url: light, dark: item.url }]);
    setPairing({ light: null });
  }

  function pickItem(item: MediaItem) {
    if (multi) return togglePick(item);
    if (!pairing) {
      const pair = canPair ? partnerOf(item) : null;
      if (pair && onSelectPair) return onSelectPair(pair.light.url, pair.dark.url);
      return onSelect?.(item.url);
    }
    if (!pairing.light) return setPairing({ light: item });
    if (pairing.light.path === item.path) return setPairing({ light: null });
    onSelectPair?.(pairing.light.url, item.url);
  }

  // Multi-file path (Media Library only). Sequential so the canvas downscale in
  // uploadImage() doesn't jank the tab, with a running count and a summary of
  // any failures / skipped non-images.
  async function uploadMany(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    const skipped = files.length - images.length;
    setError(null);
    setNotice(null);
    if (images.length === 0) {
      if (skipped > 0)
        setNotice(
          `Skipped ${skipped} non-image file${skipped === 1 ? "" : "s"}.`,
        );
      return;
    }
    setBatch({ done: 0, total: images.length });
    let failed = 0;
    for (let i = 0; i < images.length; i++) {
      if ((await putOne(images[i])).error) failed += 1;
      setBatch({ done: i + 1, total: images.length });
    }
    setBatch(null);
    if (failed > 0)
      setError(
        `${failed} of ${images.length} upload${images.length === 1 ? "" : "s"} failed.`,
      );
    if (skipped > 0)
      setNotice(`Skipped ${skipped} non-image file${skipped === 1 ? "" : "s"}.`);
  }

  function onFile(file: File) {
    if (crop) setCropFile(file);
    else doUpload(file);
  }

  // Drag-and-drop, manage mode only (pick/crop stay single-file via the button).
  function onDragOver(e: DragEvent) {
    if (mode !== "manage" || batch) return;
    e.preventDefault();
    setDragOver(true);
  }
  function onDragLeave(e: DragEvent) {
    if (mode !== "manage") return;
    // Ignore leaves that just move onto a child element.
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragOver(false);
  }
  function onDrop(e: DragEvent) {
    if (mode !== "manage") return;
    e.preventDefault();
    setDragOver(false);
    if (batch) return; // a batch is already running
    const files = e.dataTransfer.files;
    if (files && files.length) uploadMany(Array.from(files));
  }

  async function showUsage(item: MediaItem) {
    setUsageModal({ path: item.path, posts: null });
    const res = await fetch(
      `/api/admin/media?usage=${encodeURIComponent(item.path)}`,
    );
    const json = (await res.json().catch(() => ({}))) as {
      posts?: UsedInPost[];
    };
    setUsageModal({ path: item.path, posts: json.posts ?? [] });
  }

  async function remove(item: MediaItem) {
    const force = item.used > 0;
    if (force) {
      if (
        !window.confirm(
          `This image is used in ${item.used} post${item.used === 1 ? "" : "s"}. Delete anyway? Those posts will show a broken image.`,
        )
      ) {
        return;
      }
    } else if (!window.confirm("Delete this image? This can’t be undone.")) {
      return;
    }
    setError(null);
    const res = await fetch(
      `/api/admin/media?path=${encodeURIComponent(item.path)}${force ? "&force=1" : ""}`,
      { method: "DELETE" },
    );
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      setError(json.error ?? "Couldn’t delete.");
      return;
    }
    setItems((prev) => prev.filter((i) => i.path !== item.path));
  }

  const allSelected =
    items.length > 0 && items.every((i) => selected.has(i.path));

  function toggleOne(path: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) items.forEach((i) => next.delete(i.path));
      else items.forEach((i) => next.add(i.path));
      return next;
    });
  }

  // Bulk delete the selected paths. Mirrors single delete: warn (and force) if
  // any selected image is still used in a post.
  async function runBulkDelete() {
    const paths = [...selected];
    if (!paths.length) return;
    const inUse = items.filter(
      (i) => selected.has(i.path) && i.used > 0,
    ).length;
    const msg =
      inUse > 0
        ? `Delete ${paths.length} image${paths.length === 1 ? "" : "s"}? ${inUse} ${inUse === 1 ? "is" : "are"} used in posts and will show a broken image. This can’t be undone.`
        : `Delete ${paths.length} image${paths.length === 1 ? "" : "s"}? This can’t be undone.`;
    if (!window.confirm(msg)) return;

    setBulkBusy(true);
    setError(null);
    const res = await fetch("/api/admin/media/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths, force: inUse > 0 }),
    });
    setBulkBusy(false);
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      setError(
        json.error === "in_use"
          ? "Some images are used in posts — refresh and try again."
          : (json.error ?? "Couldn’t delete."),
      );
      return;
    }
    setItems((prev) => prev.filter((i) => !selected.has(i.path)));
    setSelected(new Set());
  }

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`rounded-lg transition ${
        dragOver ? "ring-2 ring-(--accent)" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading || batch !== null}
          className="rounded-md bg-(--button-bg) px-4 py-2 text-sm font-medium text-(--button-fg) disabled:opacity-50"
        >
          {batch
            ? `Uploading ${batch.done} of ${batch.total}…`
            : uploading
              ? "Uploading…"
              : mode === "manage" || multi
                ? "Upload images"
                : "Upload image"}
        </button>
        {canPair ? (
          <button
            type="button"
            onClick={() => setPairing((p) => (p ? null : { light: null }))}
            aria-pressed={pairing !== null}
            className="rounded-md border border-(--border-strong) px-3 py-1.5 text-sm"
          >
            {pairing ? "Cancel pair" : "Light + dark pair"}
          </button>
        ) : null}
        {multi ? (
          <button
            type="button"
            onClick={() => setPairing((p) => (p ? null : { light: null }))}
            aria-pressed={pairing !== null}
            className={`rounded-md border px-3 py-1.5 text-sm ${
              pairing ? "border-(--accent) text-(--accent)" : "border-(--border-strong)"
            }`}
          >
            {pairing ? "Done pairing" : "Light + dark pairs"}
          </button>
        ) : null}
        {mode === "manage" ? (
          <>
            <span className="text-sm text-(--muted)">
              or drag &amp; drop
            </span>
            <label className="flex items-center gap-2 text-sm text-(--muted)">
              <input
                type="checkbox"
                checked={orphansOnly}
                onChange={(e) => setOrphansOnly(e.target.checked)}
                className="h-4 w-4"
              />
              Show unused only
            </label>
            <button
              type="button"
              onClick={() => {
                setSelecting((v) => !v);
                setSelected(new Set());
              }}
              className="rounded-md border border-(--border-strong) px-3 py-1.5 text-sm"
            >
              {selecting ? "Cancel" : "Bulk delete"}
            </button>
          </>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple={mode === "manage" || canPair || multi}
          hidden
          onChange={(e) => {
            const files = e.target.files;
            if (files && files.length) {
              if (mode === "manage") uploadMany(Array.from(files));
              else if (multi) uploadForMulti(Array.from(files));
              else if (canPair) uploadPicked(Array.from(files));
              else onFile(files[0]);
            }
            e.target.value = "";
          }}
        />
      </div>

      {multi ? (
        <div className="sticky top-0 z-20 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-(--border) bg-(--surface) px-3 py-2">
          <p className="text-xs text-(--muted)">
            {pairing
              ? pairing.light
                ? "Now click its dark-mode version."
                : "Click the light-mode version of an image, then its dark-mode version."
              : picks.length === 0
                ? "Click images to add them, or upload several at once. Files named like photo-light.png and photo-dark.png become one light/dark image, whether uploaded or picked here. To pair other files, use Light + dark pairs."
                : `${picks.length} selected, in the order shown. Click again to remove.`}
          </p>
          <div className="flex items-center gap-2">
            {picks.length > 0 ? (
              <button
                type="button"
                onClick={() => setPicks([])}
                className="text-sm text-(--muted) hover:underline"
              >
                Clear
              </button>
            ) : null}
            <button
              type="button"
              disabled={picks.length === 0 || batch !== null}
              onClick={() => onSelectMany?.(picks)}
              className="rounded-md bg-(--button-bg) px-3 py-1.5 text-sm font-medium text-(--button-fg) disabled:opacity-50"
            >
              {picks.length > 0
                ? `Add ${picks.length} image${picks.length === 1 ? "" : "s"}`
                : "Add images"}
            </button>
          </div>
        </div>
      ) : null}
      {canPair ? (
        <p className="mt-2 text-xs text-(--muted)">
          {pairing
            ? pairing.light
              ? "Now click the dark-mode version."
              : "Click the light-mode version first."
            : "Files named like map-light.svg and map-dark.svg become a light/dark pair, whether you upload both together or pick one here. Or use Light + dark pair."}
        </p>
      ) : null}
      {error ? (
        <p className="mt-3 text-sm text-(--danger)">{error}</p>
      ) : null}
      {notice ? (
        <p className="mt-3 text-sm text-(--muted)">{notice}</p>
      ) : null}

      {mode === "manage" && selecting && items.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              className="h-4 w-4"
              aria-label="Select all images"
            />
            <span className="text-(--muted)">
              {selected.size > 0 ? `${selected.size} selected` : "Select all"}
            </span>
          </label>
          {selected.size > 0 ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={runBulkDelete}
                disabled={bulkBusy}
                className="rounded-md border border-(--danger) px-3 py-1 text-sm text-(--danger) disabled:opacity-50"
              >
                {bulkBusy ? "Deleting…" : `Delete ${selected.size}`}
              </button>
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                disabled={bulkBusy}
                className="text-sm text-(--muted) hover:underline disabled:opacity-50"
              >
                Clear
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {items.map((item) => (
          <div
            key={item.path}
            className={`relative overflow-hidden rounded-md border ${
              (mode === "manage" && selecting && selected.has(item.path)) ||
              pairing?.light?.path === item.path ||
              (multi && pickOf(item) !== -1)
                ? "border-(--accent) ring-1 ring-(--accent)"
                : "border-(--border)"
            }`}
          >
            {mode === "manage" && selecting ? (
              <label className="absolute left-1.5 top-1.5 z-10 flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm bg-black/55">
                <input
                  type="checkbox"
                  checked={selected.has(item.path)}
                  onChange={() => toggleOne(item.path)}
                  className="h-4 w-4"
                  aria-label={`Select ${item.path}`}
                />
              </label>
            ) : null}
            {multi && pickOf(item) !== -1 ? (
              <span className="absolute left-1.5 top-1.5 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-(--button-bg) px-1.5 text-xs font-medium text-(--button-fg)">
                {pickOf(item) + 1}
                {picks[pickOf(item)].dark === item.url
                  ? " · Dark"
                  : picks[pickOf(item)].dark
                    ? " · Light"
                    : ""}
              </span>
            ) : null}
            {pairing?.light?.path === item.path ? (
              <span className="absolute left-1.5 top-1.5 z-10 rounded-sm bg-black/65 px-1.5 py-0.5 text-xs text-white">
                Light
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (mode === "pick") pickItem(item);
                else if (selecting) toggleOne(item.path);
              }}
              className={`block w-full ${
                mode === "pick" || selecting
                  ? "cursor-pointer hover:opacity-90"
                  : "cursor-default"
              }`}
              aria-pressed={multi ? pickOf(item) !== -1 : undefined}
              aria-label={
                mode === "pick"
                  ? `Select ${item.path}`
                  : selecting
                    ? `Toggle selection of ${item.path}`
                    : undefined
              }
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.url}
                alt={item.alt ?? ""}
                loading="lazy"
                decoding="async"
                className="aspect-square w-full bg-(--hover) object-cover"
              />
            </button>
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs text-(--muted)">
              <span className="truncate" title={displayName(item.path) ?? undefined}>
                {displayName(item.path) ? `${displayName(item.path)} · ` : ""}
                {formatBytes(item.size_bytes)}
                {" · "}
                {item.used > 0 ? (
                  mode === "manage" ? (
                    <button
                      type="button"
                      onClick={() => showUsage(item)}
                      className="underline hover:text-(--foreground)"
                    >
                      used {item.used}×
                    </button>
                  ) : (
                    `used ${item.used}×`
                  )
                ) : (
                  "unused"
                )}
              </span>
              {mode === "manage" ? (
                <button
                  type="button"
                  onClick={() => remove(item)}
                  className="shrink-0 text-(--danger) hover:underline"
                >
                  Delete
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {loading ? (
        <p className="mt-4 text-sm text-(--muted)">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-(--muted)">
          {orphansOnly ? "No unused images." : "No images yet."}
        </p>
      ) : null}

      {hasMore && !orphansOnly ? (
        <button
          type="button"
          onClick={() => loadPage(offset + 60)}
          disabled={loading}
          className="mt-4 rounded-md border border-(--border-strong) px-4 py-2 text-sm disabled:opacity-50"
        >
          Load more
        </button>
      ) : null}

      {usageModal ? (
        <div
          ref={usageDialogRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Used in posts"
          onClick={() => setUsageModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-(--border) bg-(--surface) p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">Used in</h2>
              <button
                type="button"
                onClick={() => setUsageModal(null)}
                className="text-sm text-(--muted) hover:underline"
              >
                Close
              </button>
            </div>
            {usageModal.posts === null ? (
              <p className="mt-3 text-sm text-(--muted)">Loading…</p>
            ) : usageModal.posts.length === 0 ? (
              <p className="mt-3 text-sm text-(--muted)">
                Not referenced by any post.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {usageModal.posts.map((p) => (
                  <li key={p.id}>
                    <a
                      href={`/admin/edit/${p.id}`}
                      className="underline hover:text-(--foreground)"
                    >
                      {p.title || p.slug}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {cropFile && crop ? (
        <CoverCropper
          file={cropFile}
          aspect={crop.aspect}
          outWidth={crop.outWidth}
          title={crop.title}
          fileSuffix="img"
          onCancel={() => setCropFile(null)}
          onConfirm={(cropped) => {
            setCropFile(null);
            doUpload(cropped);
          }}
        />
      ) : null}
    </div>
  );
}

"use client";

import { MediaBrowser, type PickedImage } from "@/components/MediaBrowser";
import { useModalA11y } from "@/lib/use-modal-a11y";

type CropPreset = { aspect: number; outWidth: number; title: string };

// Modal wrapper: pick an existing image or upload a new one. Used by the editor
// for cover / OG / inline images, and (with onSelectMany) gallery images.
export function MediaPicker({
  onSelect,
  onSelectPair,
  onSelectMany,
  onClose,
  crop,
  title = "Choose image",
}: {
  onSelect: (url: string) => void;
  onSelectPair?: (lightUrl: string, darkUrl: string) => void;
  onSelectMany?: (items: PickedImage[]) => void;
  title?: string;
  onClose: () => void;
  crop?: CropPreset;
}) {
  const dialogRef = useModalA11y(true, onClose);
  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="mt-10 w-full max-w-2xl rounded-xl border border-(--border) bg-(--surface) p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-(--muted) hover:underline"
          >
            Close
          </button>
        </div>
        <div className="mt-3">
          <MediaBrowser
            mode="pick"
            crop={crop}
            onSelect={(url) => {
              onSelect(url);
              onClose();
            }}
            onSelectMany={
              onSelectMany
                ? (items) => {
                    onSelectMany(items);
                    onClose();
                  }
                : undefined
            }
            onSelectPair={
              onSelectPair
                ? (light, dark) => {
                    onSelectPair(light, dark);
                    onClose();
                  }
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
}

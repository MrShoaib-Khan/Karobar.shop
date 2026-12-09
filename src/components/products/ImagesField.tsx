"use client";

import { ChevronLeft, ChevronRight, ImagePlus, X } from "lucide-react";
import { useId } from "react";

import { cn } from "@/lib/cn";
import { PRODUCT_MAX_IMAGES } from "@/validators/products";

export type ImageItem =
  | { key: string; kind: "existing"; id: string; url: string }
  | { key: string; kind: "new"; file: File; url: string };

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

let keySeq = 0;
export const newImageKey = () => `img-${++keySeq}`;

/** Photo picker with previews: first photo is the cover; arrows reorder; nothing is uploaded until Save. */
export default function ImagesField({
  items,
  onChange,
  error,
  onError,
}: {
  items: ImageItem[];
  onChange: (items: ImageItem[]) => void;
  error?: string;
  onError: (message: string | undefined) => void;
}) {
  const inputId = useId();
  const free = PRODUCT_MAX_IMAGES - items.length;

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const picked = Array.from(files);
    const bad = picked.find((f) => !ALLOWED.includes(f.type));
    if (bad) return onError(`"${bad.name}" is not a JPG, PNG or WEBP photo`);
    const big = picked.find((f) => f.size > MAX_BYTES);
    if (big) return onError(`"${big.name}" is larger than 5 MB`);
    if (picked.length > free) onError(`Only ${PRODUCT_MAX_IMAGES} photos per product — added the first ${free}`);
    else onError(undefined);
    const added: ImageItem[] = picked.slice(0, free).map((file) => ({ key: newImageKey(), kind: "new", file, url: URL.createObjectURL(file) }));
    onChange([...items, ...added]);
  };

  const move = (index: number, delta: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange(next);
  };

  const remove = (index: number) => {
    const item = items[index];
    if (item.kind === "new") URL.revokeObjectURL(item.url);
    onChange(items.filter((_, i) => i !== index));
    onError(undefined);
  };

  return (
    <div>
      <p className="mb-2 text-xs text-slate-500">
        {items.length}/{PRODUCT_MAX_IMAGES} photos · the first one is the cover
      </p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {items.map((item, i) => (
          <li key={item.key} className="min-w-0">
            <div className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {/* eslint-disable-next-line @next/next/no-img-element -- local previews / our own file API */}
              <img src={item.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
              {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">Cover</span>}
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`Remove photo ${i + 1}`}
                className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/60 text-white backdrop-blur hover:bg-red-600"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
            {items.length > 1 && (
              <div className="mt-1 grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label={`Move photo ${i + 1} left`}
                  className="flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                >
                  <ChevronLeft size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i === items.length - 1}
                  aria-label={`Move photo ${i + 1} right`}
                  className="flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                >
                  <ChevronRight size={16} aria-hidden />
                </button>
              </div>
            )}
          </li>
        ))}
        {free > 0 && (
          <li>
            <label
              htmlFor={inputId}
              className={cn(
                "flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-center text-xs font-semibold transition",
                error ? "border-red-300 text-red-600" : "border-slate-200 text-slate-500 hover:border-emerald-400 hover:bg-emerald-50/50 hover:text-emerald-700"
              )}
            >
              <ImagePlus size={22} aria-hidden />
              Add photo
            </label>
            <input
              id={inputId}
              type="file"
              accept={ALLOWED.join(",")}
              multiple
              className="sr-only"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </li>
        )}
      </ul>
      {error ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
          {error}
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-slate-500">JPG, PNG or WEBP, up to 5 MB each. Clear photos sell better.</p>
      )}
    </div>
  );
}

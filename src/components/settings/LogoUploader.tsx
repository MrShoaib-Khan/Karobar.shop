"use client";

import { ImagePlus, Store, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui";
import { apiDelete, apiUpload } from "@/lib/fetcher";

import { useSettingsMutation, type SellerSettings } from "./useSettings";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;

/** Logo preview + upload/replace/remove. Uploads immediately (no separate save). */
export default function LogoUploader({ logoUrl, businessName, onError }: { logoUrl: string | null; businessName?: string; onError?: (message: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const upload = useSettingsMutation((file: File) => {
    const form = new FormData();
    form.set("logo", file);
    return apiUpload<SellerSettings>("/api/settings/logo", form);
  });
  const remove = useSettingsMutation(() => apiDelete<SellerSettings>("/api/settings/logo"));

  const fail = (message: string) => {
    setLocalError(message);
    onError?.(message);
  };

  const onPick = (file: File | undefined) => {
    setLocalError(null);
    if (!file) return;
    if (!TYPES.includes(file.type)) return fail("Please choose a JPG, PNG or WEBP image.");
    if (file.size > MAX_BYTES) return fail("This image is larger than 2 MB. Please choose a smaller one.");
    upload.mutate(file, { onError: (err) => fail(err.message) });
  };

  const initial = businessName?.trim().charAt(0).toUpperCase();

  return (
    <div className="flex items-center gap-4">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 text-2xl font-extrabold text-emerald-700">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="Your logo" className="h-full w-full object-cover" />
        ) : initial ? (
          <span aria-hidden>{initial}</span>
        ) : (
          <Store size={28} className="text-slate-300" aria-hidden />
        )}
      </div>
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<ImagePlus size={16} aria-hidden />} loading={upload.isPending} onClick={() => inputRef.current?.click()}>
            {logoUrl ? "Change logo" : "Upload logo"}
          </Button>
          {logoUrl && (
            <Button variant="ghost" size="icon" aria-label="Remove logo" loading={remove.isPending} onClick={() => remove.mutate(undefined, { onError: (err) => fail(err.message) })}>
              {!remove.isPending && <Trash2 size={16} aria-hidden />}
            </Button>
          )}
        </div>
        <p className={localError ? "text-xs font-medium text-red-600" : "text-xs text-slate-500"} role={localError ? "alert" : undefined}>
          {localError ?? "Square image works best. JPG, PNG or WEBP, up to 2 MB."}
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={TYPES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onPick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

"use client";

import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, FileUp, RefreshCw } from "lucide-react";
import { useId, useState } from "react";

import { Badge, Button, Modal, Spinner, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { apiUpload } from "@/lib/fetcher";
import type { ImportResult } from "@/types/product";
import { IMPORT_COLUMNS, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS } from "@/validators/products";

import { errorMessage, useRefreshCatalog } from "./hooks";
import { plural } from "./format";

type Step = "pick" | "checking" | "preview" | "importing" | "done";

function Summary({ result }: { result: ImportResult }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      {[
        { label: result.mode === "commit" ? "Added" : "New", value: result.created, tone: "text-emerald-700 bg-emerald-50" },
        { label: "Updated", value: result.updated, tone: "text-blue-700 bg-blue-50" },
        { label: result.mode === "commit" ? "Skipped" : "With errors", value: result.errorRows, tone: result.errorRows ? "text-red-700 bg-red-50" : "text-slate-500 bg-slate-50" },
      ].map((s) => (
        <div key={s.label} className={cn("rounded-xl px-2 py-3", s.tone)}>
          <p className="text-2xl font-extrabold">{s.value}</p>
          <p className="text-xs font-semibold">{s.label}</p>
        </div>
      ))}
    </div>
  );
}

function ErrorList({ result }: { result: ImportResult }) {
  if (!result.errors.length) return null;
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-slate-800">Rows to fix{result.mode === "dry_run" ? " (they will be skipped)" : ""}</p>
      <ul className="max-h-56 divide-y divide-red-100 overflow-y-auto rounded-xl border border-red-100 bg-red-50/40 text-sm">
        {result.errors.slice(0, 200).map((e, i) => (
          <li key={`${e.row}-${e.field}-${i}`} className="flex gap-3 px-3 py-2">
            <span className="shrink-0 font-semibold text-red-700">Row {e.row}</span>
            <span className="min-w-0 text-slate-700">
              {e.field && <span className="font-mono text-xs text-slate-500">{e.field}: </span>}
              {e.message}
            </span>
          </li>
        ))}
      </ul>
      {result.errors.length > 200 && <p className="mt-1 text-xs text-slate-500">…and {result.errors.length - 200} more</p>}
    </div>
  );
}

/** Upload a CSV → check it (dry run) → import the valid rows. Also: template + export downloads. */
export default function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshCatalog();
  const inputId = useId();
  const [step, setStep] = useState<Step>("pick");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string>();

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setStep("pick");
      setFile(null);
      setResult(null);
      setError(undefined);
    }
  }

  const send = async (f: File, mode: "dry_run" | "commit") => {
    const fd = new FormData();
    fd.append("file", f, f.name);
    fd.append("mode", mode);
    return apiUpload<ImportResult>("/api/products/import", fd);
  };

  const check = async (f: File) => {
    setError(undefined);
    if (!/\.(csv|txt)$/i.test(f.name)) return setError("Please choose a .csv file. In Excel or Google Sheets: File → Download / Save as → CSV.");
    if (f.size > IMPORT_MAX_BYTES) return setError("This file is larger than 2 MB. Split it into smaller files.");
    setFile(f);
    setStep("checking");
    try {
      setResult(await send(f, "dry_run"));
      setStep("preview");
    } catch (e) {
      setError(errorMessage(e));
      setStep("pick");
    }
  };

  const commit = async () => {
    if (!file) return;
    setStep("importing");
    try {
      const done = await send(file, "commit");
      setResult(done);
      setStep("done");
      refresh();
      toast.success("Import finished", `${plural(done.created, "product")} added, ${done.updated} updated`);
    } catch (e) {
      setError(errorMessage(e));
      setStep("preview");
    }
  };

  const busy = step === "checking" || step === "importing";
  const importable = result ? result.created + result.updated : 0;

  const footer =
    step === "preview" ? (
      <>
        <Button variant="secondary" icon={<RefreshCw size={16} aria-hidden />} onClick={() => setStep("pick")}>
          Choose another file
        </Button>
        <Button onClick={commit} disabled={importable === 0}>
          {importable ? `Import ${plural(importable, "product")}` : "Nothing to import"}
        </Button>
      </>
    ) : step === "done" ? (
      <Button onClick={onClose}>Done</Button>
    ) : (
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Close
      </Button>
    );

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!busy}
      size="md"
      title={step === "done" ? "Import complete" : "Import products from CSV"}
      description={step === "pick" ? "Add or update many products at once from Excel or Google Sheets." : file?.name}
      footer={footer}
    >
      {step === "pick" && (
        <div className="space-y-4">
          <ol className="space-y-3 text-sm text-slate-600">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">1</span>
              <span>
                <a href="/api/products/import/template" download className="-my-3 inline-block py-3 font-semibold text-emerald-700 underline-offset-2 hover:underline">
                  Download the template
                </a>{" "}
                and fill one product per row. Only <b>name</b> and <b>price</b> are required.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">2</span>
              <span>Save it as CSV and upload it here. We check every row before anything is saved.</span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">3</span>
              <span>A row with an SKU you already use updates that product instead of adding a copy.</span>
            </li>
          </ol>

          <label
            htmlFor={inputId}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition",
              error ? "border-red-300 bg-red-50/40" : "border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40"
            )}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <FileUp size={24} aria-hidden />
            </span>
            <span className="text-sm font-bold text-slate-900">Choose a CSV file</span>
            <span className="text-xs text-slate-500">
              Up to {IMPORT_MAX_ROWS.toLocaleString("en-US")} rows · max 2 MB
            </span>
          </label>
          <input
            id={inputId}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void check(f);
            }}
          />
          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm font-medium text-red-600">
              <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden />
              {error}
            </p>
          )}

          <details className="text-xs text-slate-500">
            <summary className="cursor-pointer py-2 font-semibold text-slate-600">Columns</summary>
            <p className="font-mono leading-relaxed">{IMPORT_COLUMNS.join(", ")}</p>
            <p className="mt-1">Status: active, draft or out_of_stock. New category names are created for you.</p>
          </details>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <FileSpreadsheet size={20} className="shrink-0 text-slate-400" aria-hidden />
              <p className="text-sm text-slate-600">Need a backup or bulk edit? Export your products.</p>
            </div>
            <a
              href="/api/products/export"
              download
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <Download size={16} aria-hidden />
              Export
            </a>
          </div>
        </div>
      )}

      {busy && (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <Spinner size={28} />
          <p className="text-sm font-semibold text-slate-700">{step === "checking" ? "Checking your file…" : "Importing products…"}</p>
          <p className="text-xs text-slate-500">This can take a few seconds for big files.</p>
        </div>
      )}

      {(step === "preview" || step === "done") && result && (
        <div className="space-y-4">
          {step === "done" ? (
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CheckCircle2 size={20} className="shrink-0" aria-hidden />
              <span>
                {plural(result.created, "product")} added and {result.updated} updated.
                {result.newCategories.length > 0 && ` New categories: ${result.newCategories.join(", ")}.`}
              </span>
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              We checked {plural(result.totalRows, "row")}.{" "}
              {result.errorRows ? "Fix the rows below and upload again, or import the good rows now." : "Everything looks good."}
            </p>
          )}
          <Summary result={result} />
          {step === "preview" && result.newCategories.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
              New categories:
              {result.newCategories.map((c) => (
                <Badge key={c} tone="violet">
                  {c}
                </Badge>
              ))}
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-red-600">
              {error}
            </p>
          )}
          <ErrorList result={result} />
        </div>
      )}
    </Modal>
  );
}

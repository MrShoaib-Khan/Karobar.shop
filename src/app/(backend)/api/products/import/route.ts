import { badRequest, ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { importProductsCsv } from "@/services/products";
import { IMPORT_MAX_BYTES, IMPORT_MODES, type ImportMode } from "@/validators/products";

/**
 * `POST /api/products/import` multipart: `file` (CSV ≤ 2 MB, ≤ 1,000 rows) and `mode`
 * (`dry_run` default → per-row errors, nothing saved; `commit` → imports the valid rows).
 */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  await enforceRateLimit(`product-import:${sellerId.toString()}`, 60, 3600, "Too many imports. Please wait a bit and try again.");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest("Please upload the CSV file as multipart form data", undefined, "INVALID_FORM");
  }
  const rawMode = String(form.get("mode") ?? req.nextUrl.searchParams.get("mode") ?? "dry_run");
  if (!(IMPORT_MODES as readonly string[]).includes(rawMode)) {
    throw badRequest("mode must be dry_run or commit", { mode: ["Must be dry_run or commit"] });
  }
  const file = form.get("file");
  if (!file || typeof file === "string") throw badRequest("Please choose a CSV file", { file: ["Choose a CSV file"] }, "FILE_REQUIRED");
  if (file.size === 0) throw badRequest("The file is empty", { file: ["The file is empty"] }, "EMPTY_FILE");
  if (file.size > IMPORT_MAX_BYTES) {
    throw badRequest("The file is too large (max 2 MB)", { file: ["Max 2 MB"] }, "FILE_TOO_LARGE");
  }
  const name = file.name?.toLowerCase() ?? "";
  const ext = name.includes(".") ? name.split(".").pop() : "";
  const looksLikeCsv = ext ? ext === "csv" || ext === "txt" : /csv|text\/plain/.test(file.type);
  if (!looksLikeCsv) {
    throw badRequest("Please upload a .csv file (in Excel: File → Save as → CSV)", { file: ["Must be a .csv file"] }, "INVALID_FILE_TYPE");
  }

  const text = new TextDecoder("utf-8").decode(await file.arrayBuffer());
  const result = await importProductsCsv({ sellerId, actor }, text, rawMode as ImportMode);
  return ok(result);
});

import { badRequest, ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { readImageUpload, saveFile } from "@/lib/storage";

/** POST /api/returns/uploads multipart `files` (≤ 5 images) → [{ id, url }] — private evidence photos for claims. */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  await enforceRateLimit(`returns-uploads:${sellerId.toString()}`, 60, 3600, "Too many uploads. Please wait a bit and try again.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest("Please upload the photos as multipart form data", undefined, "INVALID_FORM");
  }
  const files = [...form.getAll("files"), ...form.getAll("file")];
  if (!files.length) throw badRequest("Please choose a photo", undefined, "FILE_REQUIRED");
  if (files.length > 5) throw badRequest("Upload at most 5 photos at a time", undefined, "TOO_MANY_PHOTOS");
  const images = [];
  for (const f of files) images.push(await readImageUpload(f));
  const saved = [];
  for (const img of images) {
    const file = await saveFile(img.buffer, { filename: img.filename, contentType: img.contentType, sellerId, visibility: "private" });
    saved.push({ id: file.id, url: `/api/files/${file.id}` });
  }
  return ok(saved, 201);
});

import { badRequest, ok, withApi } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { removeLogo, uploadLogo } from "@/services/settings";

/** POST multipart `logo` (JPG/PNG/WEBP, max 2 MB) → settings snapshot with `profile.logoUrl`. */
export const POST = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest("Please choose an image to upload", undefined, "FILE_REQUIRED");
  }
  return ok(await uploadLogo(sellerId, form.get("logo") ?? form.get("file")), { message: "Logo updated" });
});

/** DELETE → removes the logo. */
export const DELETE = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  return ok(await removeLogo(sellerId), { message: "Logo removed" });
});

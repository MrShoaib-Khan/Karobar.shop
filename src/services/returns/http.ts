/** Request parsing shared by the returns / tracking route handlers. */
import { badRequest } from "@/lib/api";

/**
 * Reads `{ data, files }` from either a JSON body or multipart form data (`data` = JSON string,
 * files under `fileField`). Lets the tracking page send photos and tests send plain JSON.
 */
export async function readJsonOrForm(req: Request, fileField = "photos"): Promise<{ data: unknown; files: FormDataEntryValue[] }> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw badRequest("Please send the form again", undefined, "INVALID_FORM");
    }
    const raw = form.get("data");
    let data: unknown = {};
    if (typeof raw === "string" && raw) {
      try {
        data = JSON.parse(raw);
      } catch {
        throw badRequest("Please send the form again", undefined, "INVALID_JSON");
      }
    }
    const files = form.getAll(fileField).filter((f) => typeof f !== "string" && f.size > 0);
    return { data, files };
  }
  try {
    return { data: await req.json(), files: [] };
  } catch {
    throw badRequest("Request body must be valid JSON", undefined, "INVALID_JSON");
  }
}

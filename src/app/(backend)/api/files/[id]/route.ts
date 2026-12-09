import { Readable } from "node:stream";

import { type NextRequest } from "next/server";

import { notFound, withApi } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { getFile } from "@/lib/storage";

/** Streams a GridFS file. Private files are only served to their seller or an admin. */
export const GET = withApi<{ id: string }>(async (req: NextRequest, { params }) => {
  const { id } = await params;
  const file = await getFile(id);
  if (!file) throw notFound("File not found");

  if (file.visibility === "private") {
    const session = await getSession(req);
    const allowed =
      session && (session.role === "admin" || session.userId === file.sellerId);
    if (!allowed) throw notFound("File not found");
  }

  const etag = `"${file.id}"`;
  const cacheControl = file.visibility === "public" ? "public, max-age=31536000, immutable" : "private, max-age=3600";
  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": cacheControl } });
  }

  const safeName = file.filename.replace(/[^\w.\-]+/g, "_");
  return new Response(Readable.toWeb(file.stream()) as ReadableStream, {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Cache-Control": cacheControl,
      ETag: etag,
      "Last-Modified": file.uploadedAt.toUTCString(),
      "Content-Disposition": `inline; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
});

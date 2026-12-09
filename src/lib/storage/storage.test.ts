import { describe, expect, it } from "vitest";

import { GET as getFileRoute } from "@/app/(backend)/api/files/[id]/route";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

import { deleteFile, getFile, readFile, readImageUpload, saveFile, sniffImageType } from ".";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

describe("storage (GridFS)", () => {
  it("saves, reads and deletes", async () => {
    const saved = await saveFile(PNG, { filename: "a.png", contentType: "image/png", sellerId: "507f1f77bcf86cd799439011" });
    expect(saved.id).toMatch(/^[0-9a-f]{24}$/);

    const info = await getFile(saved.id);
    expect(info).toMatchObject({ filename: "a.png", contentType: "image/png", size: PNG.length, sellerId: "507f1f77bcf86cd799439011", visibility: "public" });

    const read = await readFile(saved.id);
    expect(read?.buffer.equals(PNG)).toBe(true);

    expect(await deleteFile(saved.id)).toBe(true);
    expect(await getFile(saved.id)).toBeNull();
    expect(await deleteFile(saved.id)).toBe(false);
    expect(await getFile("not-an-id")).toBeNull();
  });

  it("serves public files with caching headers", async () => {
    const saved = await saveFile(PNG, { filename: "b.png", contentType: "image/png" });
    const { status, headers, res } = await callRoute(getFileRoute, makeRequest(`/api/files/${saved.id}`), { id: saved.id });
    expect(status).toBe(200);
    expect(headers.get("content-type")).toBe("image/png");
    expect(headers.get("cache-control")).toContain("immutable");
    expect(Buffer.from(await res.arrayBuffer()).equals(PNG)).toBe(true);

    const cached = await callRoute(getFileRoute, makeRequest(`/api/files/${saved.id}`, { headers: { "if-none-match": `"${saved.id}"` } }), { id: saved.id });
    expect(cached.status).toBe(304);
  });

  it("private files need the owning seller", async () => {
    const owner = await createTestSeller();
    const other = await createTestSeller();
    const saved = await saveFile(PNG, { filename: "proof.png", contentType: "image/png", sellerId: owner.user._id, visibility: "private" });
    const url = `/api/files/${saved.id}`;
    expect((await callRoute(getFileRoute, makeRequest(url), { id: saved.id })).status).toBe(404);
    expect((await callRoute(getFileRoute, makeRequest(url, { cookie: other.cookie }), { id: saved.id })).status).toBe(404);
    expect((await callRoute(getFileRoute, makeRequest(url, { cookie: owner.cookie }), { id: saved.id })).status).toBe(200);
  });

  it("missing file → 404", async () => {
    const { status } = await callRoute(getFileRoute, makeRequest("/api/files/507f1f77bcf86cd799439011"), { id: "507f1f77bcf86cd799439011" });
    expect(status).toBe(404);
  });

  it("validates image uploads", async () => {
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(Buffer.from("RIFF0000WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(Buffer.from("GIF89a"))).toBeNull();

    const good = await readImageUpload(new File([PNG], "my photo!.png", { type: "image/png" }));
    expect(good).toMatchObject({ contentType: "image/png", filename: "my_photo_.png" });

    await expect(readImageUpload(new File([Buffer.from("GIF89a")], "x.gif", { type: "image/gif" }))).rejects.toMatchObject({ status: 400, code: "INVALID_IMAGE_TYPE" });
    await expect(readImageUpload(new File([Buffer.from("not really")], "x.png", { type: "image/png" }))).rejects.toMatchObject({ code: "INVALID_IMAGE_TYPE" });
    await expect(readImageUpload(new File([Buffer.alloc(6 * 1024 * 1024)], "big.png", { type: "image/png" }))).rejects.toMatchObject({ code: "IMAGE_TOO_LARGE" });
    await expect(readImageUpload(null)).rejects.toMatchObject({ code: "FILE_REQUIRED" });
  });
});

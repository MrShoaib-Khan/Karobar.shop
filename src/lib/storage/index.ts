import { Readable } from "node:stream";

import mongoose, { Types } from "mongoose";

import { connectDB } from "@/lib/db";
import { badRequest } from "@/lib/api/errors";

export const BUCKET_NAME = "uploads";

export type FileVisibility = "public" | "private";

export interface StoredFileInfo {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  sellerId: string | null;
  visibility: FileVisibility;
  uploadedAt: Date;
}

interface FileMetadata {
  contentType: string;
  sellerId: Types.ObjectId | null;
  visibility: FileVisibility;
}

async function bucket() {
  await connectDB();
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB connection is not ready");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

function toObjectId(id: string | Types.ObjectId): Types.ObjectId | null {
  if (id instanceof Types.ObjectId) return id;
  return /^[0-9a-fA-F]{24}$/.test(id) ? new Types.ObjectId(id) : null;
}

/** URL the file is served at. */
export function fileUrl(id: string | Types.ObjectId): string {
  return `/api/files/${id.toString()}`;
}

/**
 * Stores a file in GridFS. `public` files (product images, logos) are served to anyone;
 * `private` files (payment proofs) only to the owning seller or an admin.
 */
export async function saveFile(
  data: Buffer | Uint8Array,
  options: { filename: string; contentType: string; sellerId?: string | Types.ObjectId | null; visibility?: FileVisibility }
): Promise<StoredFileInfo> {
  const b = await bucket();
  const metadata: FileMetadata = {
    contentType: options.contentType,
    sellerId: options.sellerId ? new Types.ObjectId(options.sellerId.toString()) : null,
    visibility: options.visibility ?? "public",
  };
  const upload = b.openUploadStream(options.filename, { metadata });
  await new Promise<void>((resolve, reject) => {
    upload.once("finish", () => resolve());
    upload.once("error", reject);
    upload.end(Buffer.from(data));
  });
  return {
    id: upload.id.toString(),
    filename: options.filename,
    contentType: metadata.contentType,
    size: data.byteLength,
    sellerId: metadata.sellerId?.toString() ?? null,
    visibility: metadata.visibility,
    uploadedAt: new Date(),
  };
}

/** File info plus a function that opens a download stream; null when missing. */
export async function getFile(id: string | Types.ObjectId): Promise<(StoredFileInfo & { stream: () => Readable }) | null> {
  const oid = toObjectId(id);
  if (!oid) return null;
  const b = await bucket();
  const [doc] = await b.find({ _id: oid }).limit(1).toArray();
  if (!doc) return null;
  const meta = (doc.metadata ?? {}) as Partial<FileMetadata>;
  return {
    id: doc._id.toString(),
    filename: doc.filename,
    contentType: meta.contentType ?? "application/octet-stream",
    size: doc.length,
    sellerId: meta.sellerId?.toString() ?? null,
    visibility: meta.visibility ?? "public",
    uploadedAt: doc.uploadDate,
    stream: () => b.openDownloadStream(oid),
  };
}

/** Reads a whole file into memory (small files only). */
export async function readFile(id: string | Types.ObjectId): Promise<{ info: StoredFileInfo; buffer: Buffer } | null> {
  const file = await getFile(id);
  if (!file) return null;
  const chunks: Buffer[] = [];
  for await (const chunk of file.stream()) chunks.push(chunk as Buffer);
  const { stream: _stream, ...info } = file; // eslint-disable-line @typescript-eslint/no-unused-vars
  return { info, buffer: Buffer.concat(chunks) };
}

/** Deletes a file. Returns false when it didn't exist. */
export async function deleteFile(id: string | Types.ObjectId): Promise<boolean> {
  const oid = toObjectId(id);
  if (!oid) return false;
  const b = await bucket();
  try {
    await b.delete(oid);
    return true;
  } catch (error) {
    if (error instanceof Error && /not found/i.test(error.message)) return false;
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Image validation
// ---------------------------------------------------------------------------

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Detects jpeg/png/webp from magic bytes. */
export function sniffImageType(buffer: Uint8Array): AllowedImageType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => buffer[i] === b)) return "image/png";
  if (
    buffer.length >= 12 &&
    String.fromCharCode(...buffer.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...buffer.subarray(8, 12)) === "WEBP"
  )
    return "image/webp";
  return null;
}

/** Throws 400 unless the declared type and size are allowed. */
export function validateImageMeta(meta: { type: string; size: number }, maxBytes = MAX_IMAGE_BYTES): void {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(meta.type)) {
    throw badRequest("Only JPG, PNG or WEBP images are allowed", undefined, "INVALID_IMAGE_TYPE");
  }
  if (meta.size > maxBytes) {
    throw badRequest(`Image is too large (max ${Math.round(maxBytes / 1024 / 1024)} MB)`, undefined, "IMAGE_TOO_LARGE");
  }
  if (meta.size === 0) throw badRequest("The image is empty", undefined, "EMPTY_FILE");
}

/**
 * Validates an uploaded `File` from `req.formData()` (type, size and actual content)
 * and returns its bytes ready for `saveFile`.
 */
export async function readImageUpload(
  file: FormDataEntryValue | null,
  maxBytes = MAX_IMAGE_BYTES
): Promise<{ buffer: Buffer; contentType: AllowedImageType; filename: string; size: number }> {
  if (!file || typeof file === "string") throw badRequest("Please choose an image to upload", undefined, "FILE_REQUIRED");
  validateImageMeta({ type: file.type, size: file.size }, maxBytes);
  const buffer = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffImageType(buffer);
  if (!sniffed) throw badRequest("This file is not a valid JPG, PNG or WEBP image", undefined, "INVALID_IMAGE_TYPE");
  const filename = (file.name || "image").replace(/[^\w.\-]+/g, "_").slice(0, 120);
  return { buffer, contentType: sniffed, filename, size: buffer.length };
}

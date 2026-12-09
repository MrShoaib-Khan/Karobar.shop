import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { makeRequest, callRoute } from "@/test/helpers";
import { Category } from "@/models/Category";

import { HttpError, notFound, ok, paginated, parseBody, parsePagination, parseQuery, toObjectId, withApi } from ".";

describe("api helpers", () => {
  it("ok() wraps data", async () => {
    const res = ok({ a: 1 }, 201);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ success: true, data: { a: 1 } });
  });

  it("withApi maps HttpError", async () => {
    const handler = withApi(async () => {
      throw notFound("Nope");
    });
    const { status, body } = await callRoute(handler, makeRequest("/x"));
    expect(status).toBe(404);
    expect(body).toMatchObject({ success: false, message: "Nope", code: "NOT_FOUND" });
  });

  it("withApi passes HttpError headers (429 Retry-After)", async () => {
    const handler = withApi(async () => {
      throw new HttpError(429, "slow down", { headers: { "Retry-After": "5" } });
    });
    const { status, headers } = await callRoute(handler, makeRequest("/x"));
    expect(status).toBe(429);
    expect(headers.get("retry-after")).toBe("5");
  });

  it("withApi maps zod errors to 400 with field errors", async () => {
    const schema = z.object({ name: z.string().min(2), items: z.array(z.object({ qty: z.number().int().positive() })) });
    const handler = withApi(async (req) => ok(await parseBody(req, schema)));
    const { status, body } = await callRoute(handler, makeRequest("/x", { body: { name: "a", items: [{ qty: 0 }] } }));
    expect(status).toBe(400);
    expect(body.errors.name).toHaveLength(1);
    expect(body.errors["items.0.qty"]).toHaveLength(1);
  });

  it("invalid JSON → 400", async () => {
    const handler = withApi(async (req) => ok(await parseBody(req, z.object({}))));
    const { status, body } = await callRoute(handler, makeRequest("/x", { method: "POST", body: "{not json", headers: { "content-type": "application/json" } }));
    expect(status).toBe(400);
    expect(body.code).toBe("INVALID_JSON");
  });

  it("maps duplicate key errors to 409", async () => {
    const sellerId = new mongoose.Types.ObjectId();
    await Category.create({ sellerId, name: "Shoes", slug: "shoes" });
    const handler = withApi(async () => {
      await Category.create({ sellerId, name: "Shoes 2", slug: "shoes" });
      return ok(null);
    });
    const { status, body } = await callRoute(handler, makeRequest("/x"));
    expect(status).toBe(409);
    expect(body.code).toBe("DUPLICATE");
    expect(body.errors.slug).toBeDefined();
  });

  it("hides internals on 500", async () => {
    const original = console.error;
    console.error = () => {};
    const handler = withApi(async () => {
      throw new Error("secret connection string mongodb://user:pass@host");
    });
    const { status, body } = await callRoute(handler, makeRequest("/x"));
    console.error = original;
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain("secret");
  });

  it("parsePagination clamps values", () => {
    expect(parsePagination(new URLSearchParams(""))).toEqual({ page: 1, limit: 20, skip: 0, search: undefined });
    expect(parsePagination(new URLSearchParams("page=3&limit=10&search=%20shoe%20"))).toEqual({ page: 3, limit: 10, skip: 20, search: "shoe" });
    expect(parsePagination(new URLSearchParams("page=-2&limit=1000"))).toMatchObject({ page: 1, limit: 100 });
    expect(parsePagination(new URLSearchParams("page=abc&limit=xyz"))).toMatchObject({ page: 1, limit: 20 });
  });

  it("paginated() shapes lists", () => {
    expect(paginated([1, 2], 45, { page: 2, limit: 20 })).toEqual({ items: [1, 2], total: 45, page: 2, limit: 20, totalPages: 3 });
  });

  it("parseQuery validates search params", () => {
    const q = parseQuery(new URLSearchParams("status=a&status=b&x=1"), z.object({ status: z.array(z.string()), x: z.coerce.number() }));
    expect(q).toEqual({ status: ["a", "b"], x: 1 });
  });

  it("toObjectId treats bad ids as not found", () => {
    expect(() => toObjectId("nope", "Order")).toThrow("Order not found");
    expect(toObjectId("507f1f77bcf86cd799439011").toString()).toBe("507f1f77bcf86cd799439011");
  });
});

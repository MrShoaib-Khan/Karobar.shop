import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SESSION_COOKIE } from "@/lib/auth";
import { bookShipment } from "@/services/shipping";
import { confirmedOrder, shippingSeller } from "@/services/shipping/test-fixtures";

let token: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === SESSION_COOKIE && token ? { name, value: token } : undefined) }),
  headers: async () => new Headers(),
}));

const { LabelSheet } = await import("@/components/shipping/LabelSheet");

async function render(ids: string[], size: "a6" | "a4" = "a6") {
  try {
    return { html: renderToStaticMarkup(await LabelSheet({ ids, size, path: `/print/label/${ids[0]}` })), error: null };
  } catch (error) {
    return { html: "", error: error as { digest?: string } };
  }
}

describe("label print page", () => {
  beforeEach(() => {
    token = undefined;
  });

  it("renders the owner's label with barcode, COD, both addresses", async () => {
    const owner = await shippingSeller();
    const { order } = await confirmedOrder(owner.sellerId);
    const s = await bookShipment(owner.sellerId, { orderId: order.id, courier: "leopards" }, owner.actor);
    token = owner.token;
    const { html, error } = await render([s.id]);
    expect(error).toBeNull();
    expect(html).toContain(s.trackingNumber);
    expect(html).toContain(`aria-label="Barcode ${s.trackingNumber}"`);
    expect(html).toContain("Rs 3,000");
    expect(html).toContain("Sana Malik");
    expect(html).toContain("Karachi");
    expect(html).toContain("Shop 12, Liberty Market, Lahore");
    expect(html).toContain(order.orderNumber);
    expect(html).toContain("TEST — NOT A REAL BOOKING");
    expect(html).toContain("size: 105mm 148mm");
    const a4 = await render([s.id], "a4");
    expect(a4.html).toContain("size: A4");
  });

  it("another seller gets 404; no session → login redirect", async () => {
    const owner = await shippingSeller();
    const { order } = await confirmedOrder(owner.sellerId);
    const s = await bookShipment(owner.sellerId, { orderId: order.id }, owner.actor);
    const intruder = await shippingSeller();
    token = intruder.token;
    const res = await render([s.id]);
    expect(res.html).toBe("");
    expect(res.error?.digest).toMatch(/NEXT_HTTP_ERROR_FALLBACK;404/);
    token = undefined;
    const anon = await render([s.id]);
    expect(anon.error?.digest).toMatch(/^NEXT_REDIRECT;.*\/auth\/login\?next=/);
  });
});

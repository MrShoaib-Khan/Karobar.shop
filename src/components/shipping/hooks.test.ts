import { describe, expect, it } from "vitest";

import { orderShippingQuery } from "./hooks";

describe("order shipping query", () => {
  it("doesn't call /api/shipping/orders without an order id (Shipping page, sheet closed)", () => {
    expect(orderShippingQuery("").enabled).toBe(false);
    expect(orderShippingQuery("6b1a4f08bcfe66993da0e9ba")).toMatchObject({ enabled: true, queryKey: ["shipping", "order", "6b1a4f08bcfe66993da0e9ba"] });
  });
});

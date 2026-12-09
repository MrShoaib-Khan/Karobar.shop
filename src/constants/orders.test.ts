import { describe, expect, it } from "vitest";

import { ORDER_STATUSES, ORDER_TRANSITIONS, canTransition, isBeforePickup } from "./orders";
import { canTransitionPayment } from "./payments";

describe("order status machine", () => {
  it("allows the happy path", () => {
    expect(canTransition("pending", "confirmed")).toBe(true);
    expect(canTransition("confirmed", "processing")).toBe(true);
    expect(canTransition("processing", "shipped")).toBe(true);
    expect(canTransition("shipped", "delivered")).toBe(true);
  });

  it("allows cancel only before pickup", () => {
    expect(canTransition("pending", "cancelled")).toBe(true);
    expect(canTransition("confirmed", "cancelled")).toBe(true);
    expect(canTransition("processing", "cancelled")).toBe(true);
    expect(canTransition("shipped", "cancelled")).toBe(false);
    expect(canTransition("delivered", "cancelled")).toBe(false);
  });

  it("handles returns and re-attempts", () => {
    expect(canTransition("shipped", "return_initiated")).toBe(true);
    expect(canTransition("delivered", "return_initiated")).toBe(true);
    expect(canTransition("return_initiated", "returned")).toBe(true);
    expect(canTransition("return_initiated", "shipped")).toBe(true);
    expect(canTransition("pending", "return_initiated")).toBe(false);
  });

  it("rejects skipping steps and moving backwards", () => {
    expect(canTransition("pending", "shipped")).toBe(false);
    expect(canTransition("pending", "delivered")).toBe(false);
    expect(canTransition("delivered", "shipped")).toBe(false);
    expect(canTransition("confirmed", "pending")).toBe(false);
  });

  it("has terminal states and covers every status", () => {
    expect(ORDER_TRANSITIONS.cancelled).toEqual([]);
    expect(ORDER_TRANSITIONS.returned).toEqual([]);
    for (const status of ORDER_STATUSES) {
      expect(ORDER_TRANSITIONS[status]).toBeDefined();
      for (const next of ORDER_TRANSITIONS[status]) expect(ORDER_STATUSES).toContain(next);
    }
  });

  it("isBeforePickup", () => {
    expect(isBeforePickup({ status: "confirmed" })).toBe(true);
    expect(isBeforePickup({ status: "processing", pickedUpAt: new Date() })).toBe(false);
    expect(isBeforePickup({ status: "shipped" })).toBe(false);
  });

  it("payment status transitions", () => {
    expect(canTransitionPayment("unpaid", "paid")).toBe(true);
    expect(canTransitionPayment("paid", "refunded")).toBe(true);
    expect(canTransitionPayment("refunded", "paid")).toBe(false);
  });
});

import { expect } from "vitest";

import { Notification } from "@/models/Notification";

import { defineGuards } from "./registry";

/** Phase 4A: analytics has no `[param]` routes; notifications/[id] must 404 for another seller. */
export default defineGuards({
  prefixes: ["notifications", "analytics"],
  async setup(sellerId) {
    const n = await Notification.create({ sellerId, type: "new_order", title: "New order KRB-1001", link: "/dashboard/orders" });
    return {
      notifications: {
        params: { id: n._id.toString() },
        async verifyUnchanged() {
          expect((await Notification.findById(n._id).lean())?.readAt ?? null).toBeNull();
        },
      },
      analytics: { params: {} },
    };
  },
  bodies: {
    "notifications/[id]": { PATCH: () => ({ body: { read: true } }) },
  },
});

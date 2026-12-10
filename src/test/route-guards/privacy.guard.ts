import { defineGuards } from "./registry";

/** `customers/[id]/anonymize` uses the customer created by core.guard.ts (prefix "customers"). */
export default defineGuards({
  prefixes: [],
  async setup() {
    return {};
  },
  bodies: {
    "customers/[id]/anonymize": { POST: () => ({ body: { confirm: true } }) },
  },
});

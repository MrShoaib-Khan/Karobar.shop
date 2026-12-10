import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { POST } from "@/app/(backend)/api/contact/route";
import { clearSmsOutbox, smsOutbox } from "@/lib/sms";
import { Notification } from "@/models/Notification";
import { callRoute, createTestAdmin, makeRequest } from "@/test/helpers";

import { CONTACT_LIMITS, Lead } from ".";
import { adminOutbox, clearAdminOutbox } from "./notify";

let ipSeq = 0;
const freshIp = () => `10.0.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;
const send = (body: unknown, ip = freshIp()) => callRoute(POST, makeRequest("/api/contact", { body, headers: { "x-forwarded-for": ip } }));
const valid = { name: "Hina Shah", phone: "0321 5551234", businessName: "Hina's Closet", city: "Karachi", message: "We sell lawn suits on Instagram" };

beforeEach(() => {
  clearAdminOutbox();
  clearSmsOutbox();
});
afterEach(() => {
  delete process.env.ADMIN_NOTIFY_PHONE;
  delete process.env.ADMIN_NOTIFY_EMAIL;
});

describe("POST /api/contact", () => {
  it("stores a lead and notifies the admins (in-app, SMS, email)", async () => {
    process.env.ADMIN_NOTIFY_PHONE = "+923000000001";
    process.env.ADMIN_NOTIFY_EMAIL = "founders@example.com";
    const { user: admin } = await createTestAdmin();

    const res = await send(valid);
    expect(res.status).toBe(201);
    expect(res.body.data.received).toBe(true);

    const lead = (await Lead.findById(res.body.data.leadId).lean())!;
    expect(lead).toMatchObject({ name: "Hina Shah", phone: "+923215551234", businessName: "Hina's Closet", city: "Karachi", status: "new", source: "landing" });
    expect(lead.notifiedAt).toBeInstanceOf(Date);

    const note = await Notification.findOne({ sellerId: admin._id, "data.leadId": lead._id.toString() }).lean();
    expect(note).toMatchObject({ type: "system" });
    expect(note!.title).toContain("Hina Shah");

    expect(smsOutbox().at(-1)).toMatchObject({ to: "+923000000001" });
    expect(smsOutbox().at(-1)!.text).toContain("Hina Shah");
    expect(adminOutbox().at(-1)!.channels).toEqual(["sms", "email"]);
    expect(adminOutbox().at(-1)!.text).toContain("0321 5551234");
  });

  it("validates the fields", async () => {
    const res = await send({ name: "H", phone: "12" });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.errors).sort()).toEqual(["name", "phone"]);

    const long = await send({ ...valid, phone: "0300 1110001", message: "x".repeat(1001) });
    expect(long.status).toBe(400);
    expect(long.body.errors.message).toBeDefined();

    const bad = await callRoute(POST, makeRequest("/api/contact", { method: "POST", body: "{nope", headers: { "content-type": "application/json" } }));
    expect(bad.status).toBe(400);
  });

  it("honeypot: pretends success, stores and sends nothing", async () => {
    const before = await Lead.countDocuments();
    const res = await send({ ...valid, phone: "0300 1110002", website: "http://spam.example" });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ received: true, leadId: null });
    expect(await Lead.countDocuments()).toBe(before);
    expect(adminOutbox()).toHaveLength(0);
  });

  it("rate-limits per IP and per phone", async () => {
    const ip = freshIp();
    for (let i = 0; i < CONTACT_LIMITS.perIp.limit; i++) {
      expect((await send({ ...valid, phone: `0300 22200${10 + i}` }, ip)).status).toBe(201);
    }
    const blocked = await send({ ...valid, phone: "0300 2220099" }, ip);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();

    const phone = "0300 3330001";
    for (let i = 0; i < CONTACT_LIMITS.perPhone.limit; i++) expect((await send({ ...valid, phone })).status).toBe(201);
    expect((await send({ ...valid, phone })).status).toBe(429);
  });
});

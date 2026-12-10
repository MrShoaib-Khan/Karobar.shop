import { createHmac } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { buildJazzcashFields, createJazzcashGateway, jazzcashSecureHash, jazzcashTimestamp } from "./jazzcash";
import { mockGateway, mockSignature } from "./mock";
import { createStripeGateway, stripeCheckoutParams, verifyStripeSignature } from "./stripe";
import type { CheckoutOrder } from "./types";

const ORDER: CheckoutOrder = {
  ref: "KRBTEST123",
  orderNumber: "KRB-1001",
  businessName: "Ayesha's Boutique",
  description: "Order KRB-1001",
  payPageUrl: "https://karobar.test/pay/tok_abcdefghijklmnop",
  baseUrl: "https://karobar.test",
  customerEmail: "sana@example.com",
};

describe("JazzCash secure hash", () => {
  // Vector derived from the documented rule (HMAC-SHA256 keyed with the Integrity Salt over
  // "salt&" + non-empty pp* values sorted by field name, upper-case hex), computed independently:
  //   printf '%s' '0F5DA8A6C2&100000&TBANK&billRef&…&1.1&1' | openssl dgst -sha256 -hmac 0F5DA8A6C2
  const fields = {
    pp_Version: "1.1",
    pp_TxnType: "MWALLET",
    pp_Language: "EN",
    pp_MerchantID: "MC12345",
    pp_SubMerchantID: "",
    pp_Password: "0123456789",
    pp_BankID: "TBANK",
    pp_ProductID: "RETL",
    pp_TxnRefNo: "T20261209120000",
    pp_Amount: "100000",
    pp_TxnCurrency: "PKR",
    pp_TxnDateTime: "20261209120000",
    pp_BillReference: "billRef",
    pp_Description: "Description",
    pp_TxnExpiryDateTime: "20261210120000",
    pp_ReturnURL: "https://example.com/return",
    ppmpf_1: "1",
  };

  it("matches the known vector (empty fields and pp_SecureHash ignored, sorted by name)", () => {
    const expected = "BDE886DEE43D61B2174B15C0E0B99BBB987E28390B7CBF491516AB7FAC59DB7D";
    expect(jazzcashSecureHash(fields, "0F5DA8A6C2")).toBe(expected);
    expect(jazzcashSecureHash({ ...fields, pp_SecureHash: "whatever", other: "x" }, "0F5DA8A6C2")).toBe(expected);
  });

  it("formats timestamps in Pakistan time", () => {
    expect(jazzcashTimestamp(new Date("2026-12-09T07:00:00Z"))).toBe("20261209120000");
  });

  const config = { merchantId: "MC12345", password: "pw", integritySalt: "salt123", checkoutUrl: "https://sandbox.jazzcash.com.pk/x/" };

  it("builds a signed form post in paisa", async () => {
    const gw = createJazzcashGateway(config, () => new Date("2026-12-09T07:00:00Z"));
    const res = await gw.createCheckout(ORDER, 2500);
    expect(res.formPost?.action).toBe(config.checkoutUrl);
    const f = res.formPost!.fields;
    expect(f).toMatchObject({ pp_Amount: "250000", pp_TxnRefNo: "KRBTEST123", pp_TxnCurrency: "PKR", pp_ReturnURL: "https://karobar.test/api/webhooks/payments/jazzcash" });
    expect(f.pp_SecureHash).toBe(jazzcashSecureHash(f, "salt123"));
  });

  it("verifies callbacks and rejects a bad hash", async () => {
    const gw = createJazzcashGateway(config);
    const fields: Record<string, string> = { pp_TxnRefNo: "KRBTEST123", pp_Amount: "250000", pp_ResponseCode: "000", pp_ResponseMessage: "Thank you", pp_RetreivalReferenceNo: "R1" };
    fields.pp_SecureHash = jazzcashSecureHash(fields, "salt123");
    const ok = await gw.verifyCallback({ body: new URLSearchParams(fields).toString(), headers: new Headers() });
    expect(ok).toMatchObject({ ref: "KRBTEST123", outcome: "paid", amount: 2500, gatewayTxnId: "R1" });

    const failed: Record<string, string> = { ...fields, pp_ResponseCode: "124" };
    failed.pp_SecureHash = jazzcashSecureHash(failed, "salt123");
    expect((await gw.verifyCallback({ body: new URLSearchParams(failed).toString(), headers: new Headers() }))?.outcome).toBe("failed");

    const tampered = new URLSearchParams({ ...fields, pp_Amount: "100" }).toString();
    await expect(gw.verifyCallback({ body: tampered, headers: new Headers() })).rejects.toMatchObject({ status: 400, code: "INVALID_SIGNATURE" });
  });

  it("is NOT_CONFIGURED without credentials", async () => {
    await expect(createJazzcashGateway(null).createCheckout(ORDER, 10)).rejects.toMatchObject({ status: 503, code: "NOT_CONFIGURED" });
    expect(buildJazzcashFields(ORDER, 10, config).pp_Description).not.toMatch(/'/);
  });
});

describe("Stripe Checkout", () => {
  it("sends a form-encoded Checkout Session request with paisa amounts", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" }), { status: 200 }));
    const gw = createStripeGateway({ secretKey: "sk_test_123", webhookSecret: "whsec_test" }, fetchMock as unknown as typeof fetch);
    const res = await gw.createCheckout(ORDER, 2500);
    expect(res).toEqual({ redirectUrl: "https://checkout.stripe.com/c/pay/cs_test_1", gatewayId: "cs_test_1" });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk_test_123");
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(headers["Idempotency-Key"]).toBe("checkout-KRBTEST123");
    const body = new URLSearchParams(init.body as string);
    expect(Object.fromEntries(body)).toMatchObject({
      mode: "payment",
      "line_items[0][price_data][currency]": "pkr",
      "line_items[0][price_data][unit_amount]": "250000",
      "line_items[0][quantity]": "1",
      client_reference_id: "KRBTEST123",
      "metadata[payment_ref]": "KRBTEST123",
      success_url: "https://karobar.test/pay/tok_abcdefghijklmnop?result=success",
      cancel_url: "https://karobar.test/pay/tok_abcdefghijklmnop?result=cancelled",
      customer_email: "sana@example.com",
    });
    expect(stripeCheckoutParams(ORDER, 1).get("line_items[0][price_data][unit_amount]")).toBe("100");
  });

  it("verifies Stripe-Signature (known vector, tolerance, tampering)", () => {
    const body = '{"id":"evt_1"}';
    // printf '%s' '1765000000.{"id":"evt_1"}' | openssl dgst -sha256 -hmac whsec_test
    const sig = "329f356c8ed76e54282ecc8dd4993cf891798955fb3b8a684de493ff4e1026b0";
    expect(verifyStripeSignature(body, `t=1765000000,v1=${sig}`, "whsec_test", 1765000100)).toBe(true);
    expect(verifyStripeSignature(body, `t=1765000000,v1=bad,v1=${sig}`, "whsec_test", 1765000100)).toBe(true);
    expect(verifyStripeSignature(body, `t=1765000000,v1=${sig}`, "whsec_test", 1765000000 + 301)).toBe(false);
    expect(verifyStripeSignature('{"id":"evt_2"}', `t=1765000000,v1=${sig}`, "whsec_test", 1765000100)).toBe(false);
    expect(verifyStripeSignature(body, null, "whsec_test")).toBe(false);
  });

  it("reads checkout.session.completed and ignores other events", async () => {
    const gw = createStripeGateway({ secretKey: "sk", webhookSecret: "whsec_test" });
    const sign = (body: string) => {
      const t = Math.floor(Date.now() / 1000);
      return `t=${t},v1=${createHmac("sha256", "whsec_test").update(`${t}.${body}`).digest("hex")}`;
    };
    const event = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_1", client_reference_id: "KRBX", payment_status: "paid", amount_total: 250000, payment_intent: "pi_1" } } });
    expect(await gw.verifyCallback({ body: event, headers: new Headers({ "stripe-signature": sign(event) }) })).toMatchObject({ ref: "KRBX", outcome: "paid", amount: 2500, gatewayTxnId: "pi_1" });
    const other = JSON.stringify({ type: "charge.updated", data: { object: { client_reference_id: "KRBX" } } });
    expect(await gw.verifyCallback({ body: other, headers: new Headers({ "stripe-signature": sign(other) }) })).toBeNull();
    await expect(gw.verifyCallback({ body: event, headers: new Headers({ "stripe-signature": "t=1,v1=00" }) })).rejects.toMatchObject({ code: "INVALID_SIGNATURE" });
  });
});

describe("mock gateway", () => {
  it("redirects to the simulate page and only accepts callbacks it signed", async () => {
    const res = await mockGateway.createCheckout(ORDER, 2500);
    const url = new URL(res.redirectUrl!);
    expect(url.pathname).toBe("/pay/tok_abcdefghijklmnop/mock");
    expect(url.searchParams.get("sig")).toBe(mockSignature("KRBTEST123"));

    const good = await mockGateway.verifyCallback({ body: JSON.stringify({ ref: "KRBTEST123", outcome: "paid", sig: mockSignature("KRBTEST123"), amount: 2500 }), headers: new Headers() });
    expect(good).toMatchObject({ ref: "KRBTEST123", outcome: "paid", amount: 2500 });
    await expect(mockGateway.verifyCallback({ body: JSON.stringify({ ref: "KRBTEST123", outcome: "paid", sig: mockSignature("OTHER") }), headers: new Headers() })).rejects.toMatchObject({ code: "INVALID_SIGNATURE" });
    await expect(mockGateway.verifyCallback({ body: "nope", headers: new Headers() })).rejects.toMatchObject({ code: "INVALID_SIGNATURE" });
  });
});

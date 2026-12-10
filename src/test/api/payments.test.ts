import { describe, expect, it } from "vitest";

import * as ledger from "@/app/(backend)/api/ledger/route";
import * as ledgerCod from "@/app/(backend)/api/ledger/cod/route";
import * as ledgerExport from "@/app/(backend)/api/ledger/export/route";
import * as remittances from "@/app/(backend)/api/ledger/remittances/route";
import * as summary from "@/app/(backend)/api/ledger/summary/route";
import * as pay from "@/app/(backend)/api/pay/[token]/route";
import * as payCheckout from "@/app/(backend)/api/pay/[token]/checkout/route";
import * as payProof from "@/app/(backend)/api/pay/[token]/proof/route";
import * as approve from "@/app/(backend)/api/payments/[id]/approve/route";
import * as reject from "@/app/(backend)/api/payments/[id]/reject/route";
import * as orderPayments from "@/app/(backend)/api/payments/orders/[orderId]/route";
import * as payments from "@/app/(backend)/api/payments/route";
import * as settings from "@/app/(backend)/api/payments/settings/route";
import * as webhook from "@/app/(backend)/api/webhooks/payments/[provider]/route";
import { LedgerEntry } from "@/models/LedgerEntry";
import { Order } from "@/models/Order";
import { createOrder } from "@/services/orders";
import { makeProduct, orderInput, sellerActor } from "@/services/orders/test-fixtures";
import { callRoute, createTestSeller, makeRequest } from "@/test/helpers";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function sellerWithOrder() {
  const seller = await createTestSeller();
  const res = await callRoute(
    settings.PUT,
    makeRequest("/api/payments/settings", {
      method: "PUT",
      cookie: seller.cookie,
      body: {
        cod: { enabled: true },
        jazzcash: { enabled: true, accountTitle: "Ayesha", accountNumber: "03001234567", useGateway: true },
        easypaisa: { enabled: false, useGateway: false },
        bankTransfer: { enabled: true, bankName: "HBL", accountTitle: "Ayesha", iban: "PK36SCBL0000001123456702" },
        card: { enabled: false },
      },
    })
  );
  expect(res.status).toBe(200);
  const product = await makeProduct(seller.user._id, { price: 4000 });
  const order = await createOrder(seller.user._id, orderInput([{ productId: product._id.toString(), quantity: 1 }], { paymentMethod: "bank_transfer" }), sellerActor(seller.user._id));
  const token = (await Order.findById(order.id).lean())!.publicToken;
  return { seller, order, token };
}

describe("payments API", () => {
  it("settings: validates IBAN with field errors", async () => {
    const seller = await createTestSeller();
    const get = await callRoute(settings.GET, makeRequest("/api/payments/settings", { cookie: seller.cookie }));
    expect(get.body.data).toMatchObject({ cod: { enabled: true }, bankTransfer: { enabled: false } });
    const bad = await callRoute(
      settings.PUT,
      makeRequest("/api/payments/settings", { method: "PUT", cookie: seller.cookie, body: { ...get.body.data, bankTransfer: { enabled: true, bankName: "HBL", accountTitle: "A", iban: "PK00 1234" } } })
    );
    expect(bad.status).toBe(400);
    expect(bad.body.errors["bankTransfer.iban"][0]).toMatch(/IBAN/);
  });

  it("customer journey: public page → proof upload → seller approves → paid", async () => {
    const { seller, order, token } = await sellerWithOrder();
    const page = await callRoute(pay.GET, makeRequest(`/api/pay/${token}`), { token });
    expect(page.status).toBe(200);
    expect(page.body.data).toMatchObject({ state: "payable", order: { amountDue: 4000 } });
    expect(page.headers.get("cache-control")).toBe("no-store");

    const form = new FormData();
    form.append("file", new File([PNG], "s.png", { type: "image/png" }));
    form.append("method", "bank_transfer");
    form.append("amount", "4000");
    form.append("reference", "IBFT-55");
    const up = await callRoute(payProof.POST, makeRequest(`/api/pay/${token}/proof`, { method: "POST", formData: form, headers: { "x-forwarded-for": "10.9.0.1" } }), { token });
    expect(up.status).toBe(201);

    const queue = await callRoute(payments.GET, makeRequest("/api/payments", { cookie: seller.cookie, searchParams: { status: "submitted" } }));
    expect(queue.body.data.counts.submitted).toBe(1);
    const proof = queue.body.data.items[0];
    expect(proof).toMatchObject({ orderNumber: order.orderNumber, claimedAmount: 4000, order: { due: 4000 } });
    expect(proof.proofUrl).toMatch(/^\/api\/files\/[0-9a-f]{24}$/);

    const other = await createTestSeller();
    expect((await callRoute(approve.POST, makeRequest("/x", { cookie: other.cookie, body: {} }), { id: proof.id })).status).toBe(404);
    const ok = await callRoute(approve.POST, makeRequest("/x", { cookie: seller.cookie, body: {} }), { id: proof.id });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ paymentStatus: "paid", due: 0 });
    expect((await callRoute(reject.POST, makeRequest("/x", { cookie: seller.cookie, body: { reason: "Too late" } }), { id: proof.id })).status).toBe(409);

    const view = await callRoute(orderPayments.GET, makeRequest(`/api/payments/orders/${order.id}`, { cookie: seller.cookie }), { orderId: order.id });
    expect(view.body.data).toMatchObject({ paymentStatus: "paid", amountPaid: 4000, payUrl: `http://localhost:3000/pay/${token}` });
    expect((await callRoute(pay.GET, makeRequest(`/api/pay/${token}`), { token })).body.data.state).toBe("paid");
  });

  it("mock checkout + webhook (bad signature 400, repeat is idempotent)", async () => {
    const { token, order } = await sellerWithOrder();
    const start = await callRoute(payCheckout.POST, makeRequest(`/api/pay/${token}/checkout`, { body: { method: "jazzcash" } }), { token });
    expect(start.status).toBe(200);
    const url = new URL(start.body.data.redirectUrl);
    const body = { ref: url.searchParams.get("ref"), outcome: "paid", sig: url.searchParams.get("sig"), amount: 4000 };
    const bad = await callRoute(webhook.POST, makeRequest("/api/webhooks/payments/mock", { body: { ...body, sig: "0".repeat(64) } }), { provider: "mock" });
    expect(bad.status).toBe(400);
    const first = await callRoute(webhook.POST, makeRequest("/api/webhooks/payments/mock", { body }), { provider: "mock" });
    expect(first.body.data.status).toBe("paid");
    const again = await callRoute(webhook.POST, makeRequest("/api/webhooks/payments/mock", { body }), { provider: "mock" });
    expect(again.body.data.status).toBe("duplicate");
    expect(await LedgerEntry.countDocuments({ orderId: order.id, type: "prepaid_received" })).toBe(1);
    expect((await callRoute(webhook.POST, makeRequest("/api/webhooks/payments/paypal", { body }), { provider: "paypal" })).status).toBe(404);
    expect((await callRoute(webhook.POST, makeRequest("/api/webhooks/payments/jazzcash", { body: "pp_TxnRefNo=x" }), { provider: "jazzcash" })).status).toBe(503);
  });

  it("mark as paid, ledger, summary, COD and export are seller-scoped", async () => {
    const { seller, order } = await sellerWithOrder();
    const mark = await callRoute(orderPayments.POST, makeRequest("/x", { cookie: seller.cookie, body: { amount: 1500, method: "jazzcash", reference: "JC-1" } }), { orderId: order.id });
    expect(mark.status).toBe(201);
    expect(mark.body.data).toMatchObject({ paymentStatus: "partially_paid", due: 2500 });

    const other = await createTestSeller();
    const theirs = await callRoute(ledger.GET, makeRequest("/api/ledger", { cookie: other.cookie }));
    expect(theirs.body.data.total).toBe(0);
    const mine = await callRoute(ledger.GET, makeRequest("/api/ledger", { cookie: seller.cookie }));
    expect(mine.body.data.items[0]).toMatchObject({ type: "prepaid_received", amount: 1500, orderNumber: order.orderNumber, reference: "JC-1" });

    const sum = await callRoute(summary.GET, makeRequest("/api/ledger/summary", { cookie: seller.cookie }));
    expect(sum.body.data).toMatchObject({ prepaidReceived: 1500, netPayable: 1500 });
    expect((await callRoute(summary.GET, makeRequest("/api/ledger/summary", { cookie: seller.cookie, searchParams: { from: "12/1/2026" } }))).status).toBe(400);
    const cod = await callRoute(ledgerCod.GET, makeRequest("/api/ledger/cod", { cookie: seller.cookie }));
    expect(cod.body.data.totals).toMatchObject({ parcels: 0, outstanding: 0 });
    const csv = await callRoute(ledgerExport.GET, makeRequest("/api/ledger/export", { cookie: seller.cookie }));
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(csv.body).toContain("JC-1");

    const rem = await callRoute(remittances.POST, makeRequest("/x", { cookie: seller.cookie, body: { courier: "tcs", remittedAt: "2026-12-01" } }));
    expect(rem.status).toBe(400);
  });
});

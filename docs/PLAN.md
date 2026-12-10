# Karobar.shop — V1 Build Plan

Source: *Karobar.shop — Product & Technical Blueprint (V1)*, 31 Oct 2026.
This file is the shared plan for everyone (and every agent) working on the repo. Read it before starting a phase.

---

## 1. Decisions that differ from the blueprint

| # | Blueprint says | We do | Why |
|---|---|---|---|
| D1 | Supabase (Postgres) + Upstash Redis/QStash | **MongoDB (Mongoose)**. Rate limits and job state live in Mongo (TTL collections); scheduled work runs through cron route handlers (`/api/cron/*`, protected by `CRON_SECRET`, Vercel Cron compatible) | The repo is already on MongoDB and the team supplied a Mongo URI. Avoids extra services. Transactions need a replica set: Atlas has one, and tests use an in-memory replica set |
| D2 | Turborepo with a separate Hono/Bun agent service | **One Next.js 16 app.** Webhooks are route handlers. The agent engine lives in `src/lib/agent/` with no Next imports, so it can be moved into its own service later | Less infrastructure for a 10-seller beta |
| D3 | Real integrations with Meta, Gemini, couriers and wallets | Every external service sits behind an **adapter interface with a working `mock` provider** (the default when no keys are set). Real providers switch on through env vars. Real clients are written only from official public API docs; when docs aren't public (TCS, M&P, JazzCash/EasyPaisa merchant APIs), the adapter returns `NOT_CONFIGURED` and the mock is used | No credentials yet. The whole product must still be usable and testable end to end |
| D4 | Supabase Storage / Uploadthing | **MongoDB GridFS** behind `src/lib/storage` (served by `/api/files/[id]`) | No extra service, works on Vercel, testable in memory |
| D5 | Supabase phone OTP | `src/lib/sms` adapter. The dev provider logs the code (and returns it in the API response when `NODE_ENV !== "production"`) | Same as D3 |
| D6 | shadcn/ui | Keep the **existing hand-built Tailwind components** and their look. TanStack Query for data fetching; zod for validation (shared client/server) | Consistent with the screens already built |
| D7 | Fixed public plans on the landing page | **No public prices** (blueprint §12): the pricing section becomes "Custom pricing for every business — talk to us". Per-seller pricing is set in the admin panel | Blueprint §12 |
| D8 | Gemini only | AI: Vercel AI SDK with **OpenAI or Gemini** (`src/lib/ai/provider.ts`: `AI_PROVIDER`, else auto-detect from `OPENAI_API_KEY` / `GEMINI_API_KEY`, Gemini preferred when both; `AI_MODEL` override; a deterministic mock when no key). Tests use the AI SDK mock model | The team will use an OpenAI or a Gemini key |

## 2. Engineering conventions (all phases)

- **UI (product requirement): really nice, very simple, fully mobile-friendly.** Follow `docs/UI.md`, build screens from `src/components/ui/`, and check every screen with `scripts/screenshot.mjs` at 390×844 and 1440×900 before calling it done. No sideways scroll at 360px.

- **Next.js 16.4** (`AGENTS.md`): read the matching guide in `node_modules/next/dist/docs/` before using a Next API. `src/proxy.ts` replaces middleware; route `params` are Promises.
- **Layout:** pages in `src/app/(frontend)/…`, APIs in `src/app/(backend)/api/…`, models in `src/models/`, business logic in `src/services/<module>/`, zod schemas in `src/validators/`, adapters in `src/lib/<service>/`, shared types/constants in `src/types/` and `src/constants/`.
- **Every seller-scoped query filters by `sellerId`** taken from the verified session, never from the request body.
- **API shape:** `{ success: true, data }` / `{ success: false, message, errors? }` via helpers in `src/lib/api`. Lists accept `page`, `limit`, `search`, filters, and return `{ items, total, page, limit }`.
- **Money:** integer rupees (PKR) — no floats for amounts.
- **Phone numbers:** stored in E.164 (`+923001234567`), parsed with `libphonenumber-js`.
- **Tests:** Vitest + `mongodb-memory-server` replica set. **No test or agent ever connects to the shared Atlas database.** Route handlers are tested by calling them directly with a signed session cookie.
- **Done means:** `npm test`, `npx tsc --noEmit`, `npm run lint` (0 errors) and `npm run build` all pass.
- **Git:** small commits per finished part, imperative messages prefixed with the module (`orders: add status machine`). Commit identity is the repo-local MuzammilDaku config — never change git config.

## 3. Phases

Each phase: parallel agents in separate git worktrees (disjoint files) → merge into `main` → a verification agent runs the full suite plus an end-to-end HTTP run against the dev server on an in-memory DB → fixes → commit.

### Phase 0 — Foundation (sequential)
- Fix existing bugs: cookie name mismatch (`auth_token` vs `token`), login by phone (`phone` vs `phoneNumber`), README encoding, the 20 lint errors and the `tsc` error.
- `src/lib/db.ts` connects lazily (no throw at import). `src/lib/auth`: sign/verify JWT, `getSession()`, `requireSeller()`, `requireAdmin()`; the proxy verifies the token (not just its presence); logout route; `/api/me`.
- `src/lib/api` response/error/pagination helpers; `src/lib/storage` (GridFS); `src/lib/rate-limit` (Mongo TTL); `src/lib/audit` (audit log writer).
- **All core Mongoose models** with indexes (below) and shared enums/state machines in `src/constants/`.
- Test harness (`vitest.config`, in-memory replica set, `createTestSeller()`, request helpers) and `npm run db:memory` (starts an in-memory Mongo for the dev server and prints its URI).
- TanStack Query provider; the sidebar moved to `/dashboard/*` routes with a placeholder page for each future section.

Models: `User` (seller / admin + business profile: logo, category, description, city, address, operating hours, onboarding step), `Category`, `Product` (variants, images[≤5], stock, low-stock threshold, auto `out_of_stock`, weight, dimensions), `Customer` (per seller; phone E.164, addresses, risk score, blocked flag), `Order` (number `KRB-####` per seller, items snapshot, totals, channel, payment method/status, status + `statusHistory`, notes, `auditLog`, shipment ref, `confirmBy` SLA), `Shipment`, `Payment`, `ReturnRequest`, `Refund`, `ReturnPolicy`, `Channel`, `Conversation`, `Message`, `AgentSettings`, `CourierRateCard`, `City` (zone + remote flag), `LedgerEntry` (seller money: COD expected/received, return charges, refunds, fees), `PricingPlan`, `Invoice`, `Notification`, `Otp`, `Counter`.

Order status machine: `pending → confirmed → processing → shipped → delivered`; side exits `cancelled` (only before pickup) and `return_initiated → returned`. Payment status: `unpaid → paid → partially_refunded | refunded`.

### Phase 1 — Core seller workflow (P0) — 3 agents in parallel
- **1A Auth & onboarding:** phone OTP login and sign-up (plus email/password), OTP rate limits, onboarding wizard (business name → category → first product → connect channel), business profile and settings page (logo upload, city, address, operating hours), logout in header, account deletion request (data deletion).
- **1B Products & catalog:** product CRUD API and UI on real data, categories, simple variants (size/color/weight with price modifier), up to 5 images (GridFS), stock and low-stock alerts, Active/Draft/Out-of-stock with auto-toggle at 0, CSV bulk import with per-row errors, search/filter/pagination.
- **1C Orders & customers:** order list with filters (status, date, channel, payment method), detail with timeline, manual order creation (customer lookup/create, product and variant pick, stock check), the status machine with allowed transitions only, stock decrement on confirm and restock on cancel/return (atomic — a last-in-stock item can't be sold twice), internal notes, edit lock after pickup plus an audit log for every change, cancel rules ("in transit → RTO charges" warning), COD limit (default PKR 50,000), customers list/detail derived from orders (segments, totals), seller notification record on a new order.

### Phase 2 — Channels & AI agent (P0) — 2 agents in parallel
- **2A Channels:** WhatsApp Cloud API and Instagram Graph API adapters (webhook verify + signature check, receive, send, mock provider), connect/disconnect UI per channel (Connected / Disconnected / Error), agent on/off per channel, test message, conversation inbox (all conversations, messages, human-handoff flag, the seller can reply manually), the WhatsApp 24-hour window (outside it, only template messages are allowed), send retries, the Instagram 200 calls/hour limit, and a disconnect mid-conversation leaves the conversation in handoff.
- **2B AI agent:** engine `processInboundMessage()` with AI SDK tool calls — search products, product details (price/stock/variants straight from the DB, never invented), suggest alternatives when out of stock, collect name/phone/address/items and create the order (through the order service), order status lookup ("mera order kahan hai?"), greeting message, operating hours ("we're closed"), handoff detection, reply in the customer's language (Urdu / English / Roman Urdu), voice note → "please type your message", location pin → saved as an address hint, per-customer spam limits. AI Agent settings page, plus the "Ask anything about your store" assistant on the dashboard.

Contract between 2A and 2B: `processInboundMessage({ sellerId, channelType, conversationId, customerHandle, message }) → { replies: OutboundMessage[], handoff: boolean }` in `src/lib/agent/engine.ts`.

### Phase 3 — Money & logistics (P1) — 3 agents in parallel
- **3A Shipping:** Pakistani city list with zone and remote-area flags, rate cards per courier from the blueprint tables (editable by the admin), rate comparison with volumetric weight (L×W×H ÷ 5000), COD fee, fuel and remote surcharges, plus the platform shipping markup (from `PricingPlan`) — the seller sees only the final rate. Auto-select the cheapest COD courier. Courier adapter (book, cancel, track, label, pickup) with mock plus PostEx and Leopards clients (others `NOT_CONFIGURED`). Printable label/AWB page, pickup scheduling, a tracking webhook and a cron sync that map courier statuses to order statuses ("Ready for Return" / refused → `return_initiated` + a seller notification with Re-attempt / Accept return), COD reconciliation entries, and the Shipping page.
- **3B Payments:** payment methods per seller (COD, JazzCash, EasyPaisa, bank transfer, Stripe), payment status tracking, the public `/pay/[orderId]` page (bank-transfer proof upload, wallet adapters with mock), seller verification of proofs, wrong-amount handling (partially paid), COD remittance tracking and the expected-vs-received reconciliation, the payouts view, and the Payments page.
- **3C Returns, refunds & risk:** return policy settings (window, reasons, photo proof, who pays return shipping, refund method), the public `/track/[orderId]` page (status timeline, tracking, return/refund request with photos), seller review (approve / reject / partial), refunds recorded in the ledger (COD → manual JazzCash/EasyPaisa/bank refund marked by the seller; prepaid → original method), exchange and wrong-item flows (reship at the seller's cost), partial cancellation (recalculate totals), lost/damaged claims log, customer risk scoring (cancellations, refusals, returns), block/flag repeat offenders, dispute escalation.

### Phase 4 — Business & insights (P2) — 3 agents in parallel
- **4A Analytics & dashboard home:** real stats on the dashboard home (sales, orders, AI-handled messages, top products, recent orders, low stock), Reports page (sales over time, orders by channel/status, RTO rate, COD outstanding, refunds), in-app notifications bell with an email adapter (Resend + console mock).
- **4B Admin console & billing (polished — a headline feature):** founder admin panel (`role: admin`):
  - **Account switcher:** search every seller and switch into their account with one click; the admin can do anything the seller can (sessions from Phase 0, audit actor = admin), with a clear "Viewing as … — Return to admin" banner.
  - **Invites:** invite a business by email/phone on a **free** plan or a **custom** plan (commission %, monthly fee, AI fee per order, shipping markup %, free orders/month, notes, agreed/valid dates); the invite link pre-applies the plan at sign-up; resend/revoke.
  - **Plans & charges:** edit any seller's plan; charge a seller manually (one-off or monthly), mark paid (method + reference), waive or cancel.
  - **Billing engine:** monthly invoices from commission + monthly fee + AI fees + shipping markup − free orders, plus manual charges.
  - **Finance dashboard:** revenue per seller, platform total, outstanding; **admin activity log** (every switch-in and change).
- **4C Platform polish:** landing page updates (custom pricing per D7, real links), cron jobs (auto-cancel unconfirmed orders after the SLA, default 24h; tracking sync; COD remittance overdue alerts), security pass (PII encryption for customer phone/address at rest, rate limits on public endpoints, headers), data-deletion handling, README with setup/env docs and `.env.example`.

## 4. Decisions for the blueprint's open questions (§7)

| Gap | Default in V1 |
|---|---|
| Courier loses the package / "delivered" but not received | Seller opens a claim → `Claim` entry in the ledger; order flagged `disputed` |
| Partial delivery | Return request with item-level selection → partial refund |
| Seller confirmation SLA | Auto-cancel unconfirmed orders after 24h (setting per seller), restock |
| Stock runs out after order placed | Stock is reserved atomically when the order is placed; it can't oversell |
| Courier late on COD remittance | Overdue alert after the courier's payout cycle (TCS/Leopards 10 days, M&P 15, PostEx 5) |
| Wrong bank-transfer amount | Payment status `partially_paid` with the difference shown |
| When is a COD order "paid"? | **The customer has paid when the parcel is delivered; the seller has the money when the courier pays it out.** On delivery the collected cash is recorded on the order (`amountPaid`, `paid`) — that is also the refund limit (paid − refunded − pending, same as prepaid). A courier parcel adds `cod_expected` (pending, due after the payout cycle); the remittance settles it into `cod_received`, and only then does it count in the ledger's net payable. Self delivery → `cod_received` at once. Refused / returned → nothing paid, nothing to refund; shipping + return charges stay as money out. Refunds are money out when paid, even before remittance (`services/payments/cod.ts`) |
| EasyPaisa | **Hidden for now** (founder, 2026-12-10): no public merchant API. `EASYPAISA_ENABLED` in `src/constants/payments.ts` hides it from settings, new orders, payments, refunds, the pay/track pages, the AI and the landing page; old EasyPaisa records still show. Flip it to `true` to bring it back (and re-add it to the marketing copy) |
| Refund to JazzCash | Manual in V1 (seller marks it done, with a reference) — automated when the wallet API is configured |
| Platform fee | Calculated monthly by the billing engine; invoices issued to sellers |
| AI hallucinating prices | The agent may only quote prices/stock returned by tools; replies with numbers are checked against tool results |
| Voice note / location pin | "Please type your message" / pin stored as an address hint |
| Bot spam | 20 messages/minute and 200/day per customer, then silent with handoff |
| Two customers buying the last item | Atomic conditional stock decrement; the loser gets an out-of-stock reply with alternatives |
| WhatsApp 24-hour rule | Outside the window only approved template messages are sent |
| No courier serves the area | Rate comparison shows "no courier available"; seller can ship manually (self-delivery) |
| Weight discrepancy | Shipment stores declared vs courier-billed weight; the difference goes to the ledger |
| PII / data deletion | Customer phone and address encrypted at rest (`DATA_ENCRYPTION_KEY`); a deletion request anonymises the customer |
| Lost parcel after the claim is decided | The parcel leaves Shipping → Problems once its claim is reimbursed or rejected and is listed under **Done** with the outcome |
| AI handoff keywords | Whole words of the message text only — never the customer's own name (profile name or the order form's "Naam:" line) |
| Who gets told about a handoff / broken channel | The seller, in the bell (email optional, "Chats needing you" / "Channels & system"): once per handoff the AI or the pipeline makes (not when the seller took over), and once a day per channel when a rejected token puts it in Error |
| Billing day missed | The monthly cron issues last month's invoices on the 1st; `?month=YYYY-MM` catches up on a finished month later (already-billed sellers are skipped). Sellers get a bell notification when an invoice is issued and when it goes overdue |
| Platform fee on the invoice | Commission (after refunds, after the month's free orders) + monthly fee (pro-rated in the first month) + AI fee per AI-booked order + manual charges. The shipping markup is inside the parcel price the seller already paid, so it is revenue but never an invoice line |
| Website enquiries | Stored as leads; the founders work them in Admin → Leads (New → Contacted → Signed up / Not interested). "Invite" pre-fills the invite; signing up from that invite marks the lead converted |
| Email | One sender (`src/lib/email`, Resend). `EMAIL_PROVIDER` empty = Resend when `RESEND_API_KEY` is set, else printed outside production; production without a key sends nothing (invites can still be shared by link / WhatsApp) |

## 5. Out of scope for V1
Blueprint §10 (V2+): Facebook Marketplace, multi-seller marketplace, mobile app, AI product descriptions, discount codes (the sidebar "Marketing" section shows "Coming soon"), forecasting, international shipping.

## 6. Status (V1 release check, 10 Dec 2026)

All phases are built and merged on `main`. `npm test` (631 tests), `tsc`, `eslint` and `MONGODB_URI= npm run build` pass; `scripts/e2e/release-journey.mjs` walks the whole product over HTTP on a production build (admin → invite → sign-up → products → AI order over a signed WhatsApp webhook → courier → COD → return → refund → reports → billing → admin switch-in → invoice paid), alongside the per-phase journeys.

| Phase | Built |
|---|---|
| 0 Foundation | Lazy DB, JWT sessions + proxy, API helpers, GridFS storage, Mongo rate limits, audit log, all models, test harness on an in-memory replica set, UI kit (`docs/UI.md`) |
| 1 Core | Phone OTP + password sign-up/login, onboarding wizard, business settings; products (variants, 5 photos, stock alerts, CSV import/export); orders (status machine, atomic stock, audit, edit lock, COD limit), customers |
| 2 Channels & AI | WhatsApp Cloud API + Instagram adapters (signed webhooks, 24-hour rule, retries, IG rate limit), inbox with handoff, AI agent (OpenAI or Gemini; tools for products/orders/status; price guard; Urdu / English / Roman Urdu; hours; spam limits), playground and store assistant |
| 3 Money & logistics | Zones and rate cards, cheapest-COD courier pick, booking/labels/pickup/tracking sync, PostEx + Leopards clients; payments (COD, bank screenshots, JazzCash, Stripe), `/pay`, ledger and COD remittance; returns, refunds, exchanges, claims, risk scoring, `/track` |
| 4 Business | Dashboard home + Reports + notifications bell/emails/digest; founder admin (switcher, invites, leads, plans, charges, billing engine, invoices, finance, activity); landing page, legal drafts, crons, security headers, PII encryption, deletion |

**Mocked until keys/accounts exist** (each switches on by env var, see `.env.example`):

| Service | Without keys | Needs |
|---|---|---|
| WhatsApp / Instagram | Demo mode (simulator on dev servers) | Meta business app, app review, `META_APP_SECRET`, verify token; each seller connects their own number |
| AI | Scripted demo brain (searches products, books from an order form) | `GEMINI_API_KEY` or `OPENAI_API_KEY` |
| Couriers | Test courier outside production (rates are real rate cards). **On the live site only connected couriers can be booked; the others show "Coming soon"** (decided 2026-12-10; `ENABLE_MOCK_COURIER_ACTIONS=1` = demo/staging exception) | PostEx / Leopards merchant API keys; TCS, M&P, Trax have no public API docs → `NOT_CONFIGURED` |
| Payments | COD + bank-transfer screenshots work; mock gateway on dev only | JazzCash merchant credentials, Stripe keys; EasyPaisa is hidden for now (no public API) |
| SMS | Console (codes in the server log) | An SMS gateway behind `SMS_HTTP_URL` — **needed for phone sign-up in production** |
| Email | Console outside production; nothing in production | `RESEND_API_KEY` + a verified `EMAIL_FROM` domain |

**Known gaps / founder decisions before launch:**
- Legal review of `/privacy` and `/terms` (drafts), and the Atlas region written into `/privacy`.
- Real prices per seller (plans are custom; the landing page says "talk to us").
- Scheduled jobs (decided 2026-12-10): free setup. Daily jobs on Vercel Cron; the 5/15/30-minute jobs on GitHub Actions (`.github/workflows/scheduler.yml`), switched on by adding `APP_URL` + `CRON_SECRET` in the repo's Actions settings (docs/DEPLOY.md §5).
- EasyPaisa is hidden until there is a merchant API (or a decision to offer screenshot-only EasyPaisa).
- Refunds to JazzCash are manual (seller marks them done) until wallet APIs are available.
- `next dev` reload loop seen during the build was a stale Turbopack dev cache — `npm run dev:clean` fixes it (README → Troubleshooting).

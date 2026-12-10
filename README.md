# Karobar.shop

**Apna business, ab smart tareeqay se!** — a seller dashboard for small businesses in Pakistan that
sell on WhatsApp and Instagram.

One app for products and stock, WhatsApp + Instagram chats with an AI assistant that books orders
in Urdu, English or Roman Urdu, orders and returns, the cheapest courier with COD, and JazzCash
and bank payments — plus a tracking page for customers and a founder admin console.

- **Stack:** Next.js 16 (App Router, `src/proxy.ts`), React 19, Tailwind CSS 4, MongoDB + Mongoose 9, TanStack Query, zod, Vercel AI SDK (OpenAI or Gemini), Vitest.
- **Docs:** [build plan](docs/PLAN.md) · [UI rules](docs/UI.md) · [deploy guide](docs/DEPLOY.md) · [security](docs/SECURITY.md) · [Next.js 16 notes for agents](AGENTS.md)

## Features

| Area | What sellers get |
|---|---|
| Products | Up to 5 photos, variants (size/colour, price modifiers), stock with low-stock alerts and auto "out of stock", categories, CSV import/export |
| Channels | WhatsApp Cloud API and Instagram messaging: connect/disconnect, one inbox, human hand-off, WhatsApp 24-hour rule, send retries |
| AI assistant | Replies in Urdu, English or Roman Urdu; only quotes real prices/stock; collects details and books orders; order status lookup; operating hours; hand-off; spam limits; playground and store assistant |
| Orders | Manual + AI orders, status machine with audit log, atomic stock reservation, cancel rules (RTO warning), COD limit, confirmation SLA with auto-cancel |
| Customers | Derived from orders, segments, risk score (refusals, returns, fake orders), block list, **delete customer data** on request |
| Shipping | City zones, rate cards for TCS / Leopards / M&P / PostEx, cheapest-courier pick with COD fee, fuel and remote surcharges, booking + labels + tracking (PostEx and Leopards clients; on the live site the others show "Coming soon", a test courier stands in outside production), courier status sync |
| Payments | COD, JazzCash, bank transfer (screenshot proofs), Stripe; public pay page; ledger, COD remittance reconciliation, overdue COD alerts |
| Returns | Return policy, public tracking page with OTP-verified return / "not received" requests, seller review, refunds, exchanges, courier claims, disputes |
| Insights & admin | Dashboard home, reports and a notifications bell (with email); founder admin with account switcher, website leads, invites, custom plans, charges, monthly invoices, finance and an activity log |
| Public site | Mobile-first landing page, custom pricing (beta free) with a contact form, privacy policy and terms (drafts), sitemap, robots, manifest, Open Graph image |

Every external service (Meta, AI, couriers, gateways, SMS, email) sits behind an adapter with a
working **mock**, so the whole product runs end to end without any keys.

## Quick start

Requirements: **Node.js 20+** and npm. Google Chrome only for screenshots.

```bash
npm install
npm run dev:memory     # in-memory MongoDB (seeded) + next dev on http://localhost:3000
```

`dev:memory` never touches a real database: it starts a throw-away MongoDB replica set, creates the
demo accounts and enables the dev-only login used by the screenshot script. Extra arguments go to
`next dev` (e.g. `npm run dev:memory -- -p 3100`).

| Demo account (in-memory DB only) | Email | Password |
|---|---|---|
| Seller ("Ayesha's Boutique") | `demo@karobar.shop` | `Demo1234` |
| Admin | `admin@karobar.shop` | `Demo1234` |

Want realistic data? With the server running: `BASE_URL=http://localhost:3000 node scripts/e2e/seed-demo-data.mjs`
(15 products, 10 customers, 20 orders).

Using your own database instead:

```bash
cp .env.example .env.local   # set MONGODB_URI (a replica set, e.g. Atlas) — see the comments in the file
npm run dev
```

## Environment variables

[`.env.example`](.env.example) lists **every** variable the code reads, grouped (core, AI, Meta,
SMS, couriers, payments, landing/notifications, billing, dev) with required/optional, defaults and
where to get each value. A test fails if a new `process.env.X` is added without documenting it.

Only four are required in production: `MONGODB_URI`, `JWT_SECRET`, `DATA_ENCRYPTION_KEY` and
`CRON_SECRET` (plus `APP_URL` / `NEXT_PUBLIC_APP_URL` for correct links). Everything else switches a
real provider on instead of its mock.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev:memory` | Dev server on an in-memory MongoDB with demo accounts |
| `npm run dev` | Next.js dev server using `MONGODB_URI` from `.env.local` |
| `npm run dev:clean` | Same, after deleting the dev build cache (`.next/dev`) — use it if pages keep reloading by themselves |
| `npm run db:memory` | Only start a seeded in-memory MongoDB and print its `MONGODB_URI` |
| `npm run build` / `npm start` | Production build / server (`MONGODB_URI= npm run build` works — the DB is read lazily) |
| `npm test` / `npm run test:watch` | Vitest on an in-memory MongoDB replica set |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (0 errors required) |
| `node scripts/screenshot.mjs <url> <out.png> [w] [h] [--as email] [--impersonate email]` | Headless-Chrome screenshot, optionally signed in |
| `scripts/e2e/` | End-to-end helpers against a server on an in-memory DB: `restart-dev.sh` (`NEXT_MODE=start` serves the last build), seeds (`seed-demo-data`, `seed-analytics-demo`, `seed-shipping-demo`, `seed-admin-demo`), **`release-journey.mjs`** (the whole product on a production build — see its header), `release-ui.mjs` (every screen at 390/360/1440), and the per-phase `api-journey` / `phase2-journey` / `phase3-journey` and `*-ui` scripts (start the server with `CRON_SECRET=e2e-cron-secret`) |

### Troubleshooting: the page reloads by itself, over and over

That is a stale Turbopack dev cache (`.next/dev/cache/turbopack`), not the app: the browser keeps
getting "restart" updates for a chunk the cache thinks it already wrote. Stop the server and run
`npm run dev:clean` (or delete `.next/dev`). It happened here after many dev-server runs that were
upgraded (Next 16.4.3 → 16.4.6) and killed mid-run; a fresh cache never looped.

## Testing

```bash
npm test               # all suites (~1–2 min)
npx vitest run src/services/cron   # one folder
```

- Every test file gets its own database on a shared in-memory replica set (`src/test/global-setup.ts`). **No test ever connects to a real database.**
- Route handlers are called directly with a signed session cookie (`src/test/helpers.ts`: `createTestSeller()`, `makeRequest()`, `callRoute()`).
- `src/test/api/route-guards.test.ts` walks every API route: 401 without a session, 404 across sellers, 403 on admin routes. A new `[param]` route needs a body in `src/test/route-guards/<module>.guard.ts`.
- `src/test/platform/` checks the security headers, that `.env.example` is complete, and that every cron route is scheduled once (daily ones in `vercel.json`, frequent ones in the GitHub scheduler).

"Done" for any change: `npm test`, `npm run typecheck`, `npm run lint` and `MONGODB_URI= npm run build` all pass.

## Scheduled jobs

Each job is a `/api/cron/*` route called with `Authorization: Bearer $CRON_SECRET`. Two free schedulers
(details in [docs/DEPLOY.md](docs/DEPLOY.md#5-cron-jobs)):

- **Vercel Cron** ([`vercel.json`](vercel.json)), once a day: overdue COD alerts, the email digest, monthly billing.
- **GitHub Actions** ([`.github/workflows/scheduler.yml`](.github/workflows/scheduler.yml)), every 5/15/30 min:
  channel send retries, notification emails, the order confirmation SLA (auto-cancel), courier tracking sync.
  Switch it on by adding the `APP_URL` variable and the `CRON_SECRET` secret under the repo's
  Settings → Secrets and variables → Actions.

## Project structure

```
src/
  app/(frontend)/            pages: landing (home), privacy, terms, contact, auth, dashboard/*, admin, pay, track, print
  app/(backend)/api/         route handlers (REST, webhooks, cron)
  app/{sitemap,robots,manifest}.ts, opengraph-image.tsx, icon.svg
  components/ui/             shared UI kit (see docs/UI.md)
  components/landing/        public site (server components; only the menu and contact form are client)
  components/<module>/       dashboard screens per module
  constants/                 statuses, state machines, couriers, channels, cities
  lib/                       api · auth · db · crypto · rate-limit · storage (GridFS) · audit · phone ·
                             ai · agent (engine, no Next imports) · channels · couriers · payments · sms
  models/                    Mongoose models (all seller data scoped by sellerId)
  services/                  business logic per module (orders, inventory, customers, channels, agent,
                             shipping, payments, ledger, returns, refunds, risk, cron, privacy, contact…)
  validators/                zod schemas shared by client and server
  proxy.ts                   route protection (replaces middleware in Next 16)
  test/                      test harness, route-guard registry, platform checks
scripts/                     dev-memory, db-memory, screenshot, e2e helpers
docs/                        PLAN, UI, DEPLOY, SECURITY
```

## Conventions (short)

- API responses: `{ success: true, data }` / `{ success: false, message, code?, errors? }` via `ok()`, `fail()` and `withApi()` from `@/lib/api`.
- Every seller-scoped query filters by `sellerId` from `requireSeller(req)` — never from the request body.
- Money is integer PKR. Phones are E.164 (`+923001234567`), parsed with `normalizePhone()`.
- Real integrations only from official public docs; otherwise the adapter returns `NOT_CONFIGURED` and the mock is used.
- Small commits per finished part, prefixed with the module (`orders: …`).

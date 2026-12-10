# Karobar.shop

Seller dashboard for Pakistani small businesses: products, orders and customers, WhatsApp/Instagram
selling with an AI agent, couriers, payments (COD, JazzCash, EasyPaisa, bank transfer) and returns.

- **Stack:** Next.js 16 (App Router, `src/proxy.ts`), React 19, Tailwind 4, MongoDB + Mongoose 9, TanStack Query, zod, Vercel AI SDK (OpenAI or Gemini).
- **Plan:** [`docs/PLAN.md`](docs/PLAN.md) · **UI rules:** [`docs/UI.md`](docs/UI.md) · **Next.js 16 notes for agents:** [`AGENTS.md`](AGENTS.md)

## Getting started

Requirements: Node.js 20+ and npm. Google Chrome is only needed for `scripts/screenshot.mjs`.

```bash
npm install
cp .env.example .env.local     # fill in values (see below)
npm run dev                    # http://localhost:3000, uses MONGODB_URI from .env.local
```

No database? Run everything against a throw-away in-memory MongoDB:

```bash
npm run dev:memory             # in-memory replica set + demo accounts + next dev
```

Demo accounts (in-memory DB only): seller `demo@karobar.shop`, admin `admin@karobar.shop`, password `Demo1234`.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | yes (runtime) | MongoDB connection string. Must be a replica set (Atlas is). Read lazily, so `next build` works without it. |
| `JWT_SECRET` | yes in production | Signs session cookies (`auth_token`). A dev-only fallback is used outside production. |
| `DATA_ENCRYPTION_KEY` | yes in production | 32-byte key (64 hex chars) for AES-256-GCM encryption of customer PII. Dev fallback outside production. |
| `AI_PROVIDER` | no | `openai`, `google` or `mock`. Empty = auto-detect from keys. |
| `OPENAI_API_KEY` | no | Use OpenAI models. |
| `GOOGLE_GENERATIVE_AI_API_KEY` / `GEMINI_API_KEY` | no | Use Gemini models (preferred when both keys are set). |
| `AI_MODEL` | no | Model id override (defaults in `src/lib/ai/provider.ts`). |
| `ENABLE_DEV_LOGIN` | no | `1` enables `GET /api/dev/login` outside production (screenshots). |

Without any AI key the app uses a deterministic demo model, so everything still works.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Next.js dev server |
| `npm run dev:memory` | Dev server on an in-memory MongoDB with demo accounts (never touches your real DB) |
| `npm run db:memory` | Only start an in-memory MongoDB (seeded) and print `MONGODB_URI=…` |
| `npm run build` / `npm start` | Production build / server |
| `npm test` / `npm run test:watch` | Vitest (in-memory MongoDB replica set) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `node scripts/screenshot.mjs <url> <out.png> [w] [h] [--as email] [--impersonate email]` | Headless-Chrome screenshot, optionally signed in (dev login) |
| `scripts/e2e/` | End-to-end checks against a server on an in-memory DB: `restart-dev.sh` (starts it; `NEXT_MODE=start` serves the last build), `seed-demo-data.mjs` (realistic demo data), `api-journey.mjs` (HTTP walk-through of the seller workflow), `ui-tour.mjs` / `ui-flows.mjs` (headless-Chrome screenshots at 390/360/1440 and clicked-through journeys), `phase2-journey.mjs` / `phase2-ui.mjs` (WhatsApp demo channel + AI agent end to end, and screenshots of the inbox, channels and AI Agent pages; start the server with `CRON_SECRET=e2e-cron-secret`) |

## Project layout

```
src/
  app/(frontend)/…        pages (dashboard under /dashboard, admin under /admin)
  app/(backend)/api/…     route handlers
  components/ui           shared UI kit (see docs/UI.md)
  components/dashboard    dashboard shell (sidebar drawer, header, impersonation banner)
  constants/              statuses, state machines, couriers, channels, provinces
  lib/                    api · auth · storage (GridFS) · rate-limit · audit · crypto · phone · ai · db · fetcher
  models/                 Mongoose models (one per file, all seller data scoped by sellerId)
  services/               business logic
  validators/             zod schemas shared by client and server
  test/                   test harness (global in-memory replica set, helpers)
```

## Conventions (short)

- API responses: `{ success: true, data }` / `{ success: false, message, code?, errors? }` via `ok()`, `fail()` and `withApi()` from `@/lib/api`.
- Every seller-scoped query filters by `sellerId` from `requireSeller(req)` — never from the request body.
- Money is integer PKR. Phones are E.164 (`+923001234567`), parsed with `normalizePhone()`.
- Done means `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` all pass.
- Tests never connect to a real database.

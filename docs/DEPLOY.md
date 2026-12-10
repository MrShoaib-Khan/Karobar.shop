# Deploying Karobar.shop

Production setup on **Vercel** (app + cron) and **MongoDB Atlas** (database), then Meta, couriers,
payments, SMS/email and the first admin. Every variable mentioned here is documented in
[`.env.example`](../.env.example); the security side is in [SECURITY.md](SECURITY.md).

---

## 1. MongoDB Atlas

1. Create a project and a cluster (M10+ for production; M0/M2 is fine for a beta trial — all are replica sets, which the app needs for transactions).
2. **Region:** Atlas has no region in Pakistan. Pick **AWS Mumbai (`ap-south-1`)** — closest to Pakistani users and to the Vercel function region `bom1` set in `vercel.json` — unless a PTA / data-protection rule requires something else. Write the final region into `/privacy` (§ "Where your data is stored").
3. **Database Access:** add a user with *Read and write to any database* scoped to the app database only (Built-in Role `readWrite@karobar`). Long random password.
4. **Network Access:** Vercel functions have no fixed IPs. Use Atlas private endpoints / Vercel Secure Compute if available on your plan; otherwise allow `0.0.0.0/0` and rely on the strong password + TLS.
5. **Backup:** turn on cloud backups (and point-in-time restore on M10+).
6. Connect → Drivers → copy the `mongodb+srv://…` string, add the database name: `…mongodb.net/karobar?retryWrites=true&w=majority` → this is `MONGODB_URI`.

Indexes are created by Mongoose on first use (`autoIndex`). TTL collections (OTP codes, rate limits) clean themselves.

## 2. Vercel

1. Import the Git repository (Framework preset: Next.js; build command `next build`; Node 20+).
2. **Environment variables** (Production, and Preview with separate values):

   | Variable | Value |
   |---|---|
   | `MONGODB_URI` | from step 1 |
   | `JWT_SECRET` | `openssl rand -base64 48` |
   | `DATA_ENCRYPTION_KEY` | `openssl rand -hex 32` — **save a copy**; changing it later makes encrypted data unreadable |
   | `CRON_SECRET` | `openssl rand -hex 32` |
   | `APP_URL`, `NEXT_PUBLIC_APP_URL` | `https://karobar.shop` (your domain, no trailing slash) |
   | `NEXT_PUBLIC_CONTACT_WHATSAPP` | founders' WhatsApp, e.g. `923001234567` (shows the WhatsApp buttons) |
   | `ADMIN_NOTIFY_PHONE` / `ADMIN_NOTIFY_EMAIL` | where new leads from the contact form go |
   | AI | `GEMINI_API_KEY` (or `GOOGLE_GENERATIVE_AI_API_KEY`) and/or `OPENAI_API_KEY` |

   `NEXT_PUBLIC_*` values are baked in at build time — redeploy after changing them.
3. **Domain:** add `karobar.shop` (and `www` → redirect). HTTPS is automatic; production builds send HSTS.
4. Deploy. `next build` doesn't need the database (`MONGODB_URI` is read lazily).
5. Check: `curl -sI https://karobar.shop/ | grep -iE "content-security|strict-transport|x-frame"` and open `/`, `/auth/login`, `/dashboard`, `/dashboard/inbox`, a pay link and a tracking link with the browser console open — no CSP errors.

Must **not** be set in production: `ENABLE_DEV_LOGIN`, `ENABLE_MOCK_COURIER_ACTIONS`, `PAYMENTS_MOCK=1`, `CHANNELS_SIMULATOR`, `SMS_PROVIDER=console`, `EMAIL_PROVIDER=console`.

## 3. First admin

The founder admin console (`/admin`) needs a user with `role: "admin"`.

- **Phase 4B adds `scripts/create-admin.mjs`**: `MONGODB_URI="mongodb+srv://…" node scripts/create-admin.mjs` (see the script's header for its arguments — name, email, phone, password).
- Until that script is merged: sign up normally at `/auth/register`, then in Atlas → Browse Collections → `users`, set `role` to `"admin"` on your user (and `isActive: true`). Log out and back in.

Keep admin accounts to the founders: admins can open any seller account (every switch-in is logged).

## 4. SMS and email

- **SMS** (login codes, customer messages, lead alerts): `SMS_PROVIDER=http`, `SMS_HTTP_URL` (an endpoint that accepts `POST {to, text, from}` JSON — most Pakistani gateways need a tiny proxy in front), `SMS_HTTP_AUTH` (sent as `Authorization`), `SMS_SENDER_ID` (your approved mask). Without it, phone-code login is disabled in production and email + password still works.
- **Email** (notifications, digests, admin messages and invites, lead alerts — all through `src/lib/email`): `RESEND_API_KEY` from resend.com and `EMAIL_FROM` on a domain you verified there (e.g. `Karobar.shop <hello@karobar.shop>`). Leave `EMAIL_PROVIDER` empty (it picks Resend when the key is set). Without a key, production sends no email (invites can still be shared by link/WhatsApp); never set `EMAIL_PROVIDER=console` in production.

## 5. Cron jobs

`vercel.json` schedules every `/api/cron/*` route. Vercel calls each with `GET` and `Authorization: Bearer $CRON_SECRET`; all jobs are idempotent (safe to re-run or run late). Times are UTC (Pakistan = UTC+5).

| Path | Schedule | What it does | From |
|---|---|---|---|
| `/api/cron/channels/retry` | every 5 min | Retries failed WhatsApp/Instagram sends whose backoff has passed | Phase 2A |
| `/api/cron/orders/sla` | every 15 min | Cancels orders still **pending** past `confirmBy` (seller SLA, default 24h): restock, refund record if prepaid, seller notification. Sellers can switch it off (Settings → Orders) | Phase 4C |
| `/api/cron/shipping/sync` | every 30 min | Polls couriers for active shipments, maps statuses to orders, cancels bookings of cancelled orders | Phase 3A |
| `/api/cron/notifications/emails` | every 5 min | Sends queued notification emails | Phase 4A |
| `/api/cron/payments/cod-overdue` | daily 04:00 (09:00 PKT) | Alerts sellers once per `cod_expected` entry still unpaid after the courier's payout cycle | Phase 4C |
| `/api/cron/notifications/digest` | daily 03:00 (08:00 PKT) | Daily email digest for sellers who opted in | Phase 4A |
| `/api/cron/billing/monthly` | daily 00:30 (05:30 PKT) | Plan changes, monthly charges, invoices on the 1st, overdue marking, invite expiry. Missed the 1st? Call it with `?month=2026-11` to issue that finished month (already-billed sellers are skipped) | Phase 4B |

Notes:

- The Phase 4A and 4B routes live on those branches; they are in `vercel.json` already so the schedule is complete once everything is merged. `src/test/platform/vercel-crons.test.ts` fails if a cron route exists without a schedule.
- **Vercel Hobby** runs crons at most once a day. The 5/15/30-minute jobs need **Pro**; on Hobby, call them from an external scheduler (e.g. cron-job.org or a GitHub Action) with the same `Authorization` header.
- Run one by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://karobar.shop/api/cron/orders/sla` → `{ success: true, data: { checked, cancelled, … } }`.

## 6. WhatsApp and Instagram (Meta)

1. developers.facebook.com → create a **Business** app; add **WhatsApp** and **Instagram** (Messenger API for Instagram) products.
2. App → Settings → Basic → **App secret** → `META_APP_SECRET`. Pick any random string as `META_WEBHOOK_VERIFY_TOKEN`.
3. Webhooks:
   - WhatsApp → Configuration → Callback URL `https://karobar.shop/api/webhooks/whatsapp`, verify token = `META_WEBHOOK_VERIFY_TOKEN`; subscribe to `messages`.
   - Instagram → Webhooks → `https://karobar.shop/api/webhooks/instagram`, same token; subscribe to `messages`.
4. Business verification and app review (permissions `whatsapp_business_messaging`, `instagram_manage_messages`, …) can take from a few days to a few weeks — sellers can use everything else meanwhile, and channels work in demo mode.
5. Sellers then connect their own number / account from **Channels** in the dashboard (their tokens are stored encrypted).

## 7. Couriers

| Courier | Variables | Webhook |
|---|---|---|
| PostEx | `POSTEX_API_TOKEN`, optional `POSTEX_PICKUP_ADDRESS_CODE`, `POSTEX_BASE_URL` | `https://karobar.shop/api/webhooks/couriers/postex` with `COURIER_WEBHOOK_SECRET_POSTEX` (or the shared `COURIER_WEBHOOK_SECRET`) |
| Leopards | `LEOPARDS_API_KEY`, `LEOPARDS_API_PASSWORD`, optional `LEOPARDS_BASE_URL` (staging URL in `.env.example`) | `…/api/webhooks/couriers/leopards` with `COURIER_WEBHOOK_SECRET_LEOPARDS` |
| TCS, M&P | no public API docs yet → `NOT_CONFIGURED` (rates still compared; booking via mock / manually) | — |

The secret goes in the `x-webhook-secret` header, `Authorization: Bearer …`, or `?secret=` if the courier only lets you set a URL. Rate cards are editable by the admin. Even without webhooks, the `shipping/sync` cron keeps statuses fresh.

## 8. Payment gateways

| Gateway | Variables | Callback / webhook |
|---|---|---|
| JazzCash (hosted checkout) | `JAZZCASH_MERCHANT_ID`, `JAZZCASH_PASSWORD`, `JAZZCASH_INTEGRITY_SALT`, `JAZZCASH_ENV=production` | Return URL `https://karobar.shop/api/webhooks/payments/jazzcash` is sent with each checkout (needs `APP_URL`); the CSP already allows the JazzCash form |
| Stripe (cards) | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | `https://karobar.shop/api/webhooks/payments/stripe` (event `checkout.session.completed`) |
| EasyPaisa | merchant API not publicly documented → `NOT_CONFIGURED` | customers pay by wallet transfer + screenshot |
| Bank transfer | nothing — sellers add their account in Payments → Settings | screenshot proofs |

Leave `PAYMENTS_MOCK` unset in production (the mock gateway is off there by default).

## 9. Platform billing (Phase 4B)

How sellers pay Karobar.shop invoices: `BILLING_BANK_NAME`, `BILLING_ACCOUNT_TITLE`, `BILLING_ACCOUNT_NUMBER`, `BILLING_JAZZCASH_NUMBER`, `BILLING_EASYPAISA_NUMBER`, `BILLING_PAYMENT_NOTE`, `BILLING_DUE_DAYS` (default 7).

## 10. Before you invite sellers

Go through the **pre-launch checklist in [SECURITY.md](SECURITY.md#9-pre-launch-checklist)** — rotate tokens, set the secrets, confirm the Atlas region, legal review of `/privacy` and `/terms`.

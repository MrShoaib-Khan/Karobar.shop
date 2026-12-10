# Karobar.shop — Security

What is protected, how, what is still missing, and the checklist to run before launch.
Keep this file up to date when you add a public endpoint, a secret or a new kind of personal data.

---

## 1. Accounts and sessions

| What | How |
|---|---|
| Session | JWT (HS256, `jose`) signed with `JWT_SECRET`, in the `auth_token` cookie: `httpOnly`, `sameSite=lax`, `secure` in production, 7-day expiry. Production refuses to sign or verify without `JWT_SECRET`. |
| Route protection | `src/proxy.ts` verifies the token (signature + expiry, not just presence) for `/dashboard` and `/admin`. Every API calls `requireSeller()` / `requireAdmin()` itself. |
| Passwords | bcrypt hashes. Never returned by any API. |
| Login codes (OTP) | 6 digits, stored only as an HMAC, expire after 5 minutes, limited attempts per code. |
| Seller isolation | Every query filters by the `sellerId` from the verified session, never from the request. `src/test/api/route-guards.test.ts` walks **every** route: 401 without a cookie, 404 with another seller's ids (and the owner's data unchanged), 403 for sellers on admin routes. |
| Admin access | Admins can open a seller account ("Viewing as …" banner). Every switch-in and admin change is written to `AdminAuditLog`; order audit entries record the admin as the actor. Only the seller can request their own account deletion. |
| CSRF | Session cookie is `sameSite=lax` (not sent on cross-site POST/PATCH/DELETE) and APIs only accept JSON or multipart bodies. |

## 2. Personal data

| What | How |
|---|---|
| Customer phone numbers and address lines (on customer records), refund account numbers, WhatsApp/Instagram access tokens | AES-256-GCM field encryption with `DATA_ENCRYPTION_KEY` (`src/lib/crypto`). Customers are looked up by an HMAC of the phone (`phoneHash`), never by the plaintext. |
| Whole database | MongoDB Atlas encrypts storage at rest; TLS in transit. |
| Deletion on request | Customer screen → **Delete customer data** (`src/services/privacy`): one transaction removes the customer's name, phone, email, handles, addresses, notes and tags, and the copies in orders (snapshot, address, customer note, audit-log values), shipments, conversations and messages (media files deleted), payments (sender name, raw gateway payloads), returns, refunds, notification bodies and pending OTPs. Amounts, statuses, items and dates stay. Logged in `privacy_logs` (no personal data in the log) and as an order audit entry. Refused while an order is still open. |
| Seller account deletion | Seller requests it in Settings (account deactivated, session cleared); the admin processes it (Phase 4B). |
| Public links | Tracking (`/track/<token>`) and pay (`/pay/<token>`) pages use random tokens, show a masked address, and need an SMS code before a customer can request a return. `robots.ts` keeps them (and `/dashboard`, `/admin`, `/api`) out of search engines; their APIs send `X-Robots-Tag: noindex` and `Cache-Control: no-store`. |

## 3. Public (unauthenticated) endpoints and rate limits

All limits are fixed windows stored in MongoDB (`rate_limits`, TTL-cleaned) via `src/lib/rate-limit`. Over the limit → `429` with `Retry-After`.

| Endpoint | Limit |
|---|---|
| `POST /api/auth/login` | 20 per IP / 15 min |
| `POST /api/auth/register`, OTP sign-up | 10 per IP / hour |
| `POST /api/auth/otp/request` | 3 per phone / 10 min, 10 per IP / 10 min |
| `POST /api/auth/otp/verify` | 30 attempts per IP / 10 min + limited attempts per code |
| `GET /api/auth/invites/:token` | 30 per IP / 10 min |
| `GET /api/track/:token` | 120 per IP / 10 min |
| `POST /api/track/:token/otp` | 5 per order / hour (+ the OTP limits) |
| Track actions (return, not received, reply, escalate) | 6 per order / day, 20 per IP / day, OTP session required |
| `GET /api/pay/:token` | 120 per IP / 10 min |
| `POST /api/pay/:token/proof` | 5 per order / hour, 10 per IP / hour |
| `POST /api/pay/:token/checkout` | 10 per order / hour, 20 per IP / hour |
| `POST /api/contact` | 5 per IP / hour, 3 per phone / day, plus a honeypot field |
| `POST /api/webhooks/whatsapp`, `/instagram` | 600 per IP / min; **HMAC-SHA256 signature** (`X-Hub-Signature-256`, `META_APP_SECRET`) checked on the raw body; `GET` handshake needs `META_WEBHOOK_VERIFY_TOKEN` |
| `POST /api/webhooks/couriers/:courier` | shared secret (`COURIER_WEBHOOK_SECRET[_<COURIER>]`, constant-time compare), 600 / min per courier |
| `POST /api/webhooks/payments/:provider` | 300 per IP / min; gateway signature (Stripe-Signature, JazzCash secure hash, signed mock callbacks); idempotent |
| `GET|POST /api/cron/*` | `Authorization: Bearer $CRON_SECRET` (constant-time compare); 503 when the secret isn't set |
| `GET /api/files/:id` | public files only; private files (payment screenshots, return photos) need the owner's or an admin's session |
| `GET /api/dev/login` | 404 unless `NODE_ENV !== "production"` **and** `ENABLE_DEV_LOGIN=1` |
| `GET /api/test` | static health JSON, no data |

IP addresses come from `x-forwarded-for` (first entry). On Vercel that header is set by the platform; behind any other proxy make sure it is overwritten, or limits can be dodged.

## 4. HTTP security headers

Set in `next.config.ts` (`headers()`) for every page **and** API response; tested in `src/test/platform/security-headers.test.ts` and checked against `next start` with headless Chrome (login, dashboard, inbox, pay and track pages load with no CSP errors).

| Header | Value |
|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://sandbox.jazzcash.com.pk https://payments.jazzcash.com.pk; frame-ancestors 'none'; upgrade-insecure-requests` (dev adds `'unsafe-eval'` and `ws:` for React debugging/HMR; `upgrade-insecure-requests` only on HTTPS deployments) |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` — HTTPS production deployments only (built on Vercel, or with an `https://` `APP_URL`), together with `upgrade-insecure-requests`, so a local `next start` on http://localhost keeps working |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `/api/files/*` only | `Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox` — an uploaded file can never run as a page |
| `X-Powered-By` | removed (`poweredByHeader: false`) |

Expected report: pages that validate forms with zod log one `script-src eval` violation — zod v4 probes `new Function` once to decide whether it may JIT-compile schemas, catches the error and falls back. Nothing breaks; `z.config({ jitless: true })` in the client providers would silence it.

Why `'unsafe-inline'` for scripts: Next.js injects inline bootstrap scripts. The alternative is a per-request nonce from `src/proxy.ts`, which forces every page to render dynamically (no static landing page / CDN cache). Revisit when the app needs a stricter policy (see gaps).

## 5. Uploads

Images only (JPEG/PNG/WebP), checked by magic bytes, max 5 MB, max 5 per product / return. Stored in GridFS; payment screenshots and return photos are `private`. Served with `nosniff`, the sandbox CSP above and `Content-Disposition: inline` with a sanitised filename.

## 6. Logs and errors

- API errors return a generic message on 500 (`withApi`); details go to the server log only. A test makes sure a Mongo URI in an error never reaches the response.
- No secrets are logged. Checked with `grep` over every `console.*` call: tokens, keys, passwords and OTP codes are never printed — **except** the `console` SMS provider, which prints messages (including login codes) by design for development. Never set `SMS_PROVIDER=console` in production (unset fails safely with `NOT_CONFIGURED`).
- Contact leads, privacy logs and cron summaries contain ids and counts, not personal data.

## 7. Dependencies

`npm audit --omit=dev` → **0 vulnerabilities** (10 Dec 2026). No new dependencies were added for Phase 4C. Run it again before every release.

## 8. Known gaps (accepted for the beta)

1. **CSP allows inline scripts** (`'unsafe-inline'`) — see §4. Mitigated by React's escaping and no `dangerouslySetInnerHTML` with user data (only the JSON-LD block, which escapes `<`).
2. **Copies of customer PII are not field-encrypted**: the customer record is, but the snapshot on orders (name, phone, address), shipment destinations and chat messages are stored in plaintext (protected by Atlas disk encryption and access control only). Encrypting them needs changes in the order, shipping and channel services.
3. **Rate limits are per IP** in a fixed window; a botnet can spread requests. Fine for the beta; add a WAF / Vercel Firewall rules for launch.
4. **No 2FA for admin accounts** and no login alerts. Admins can open any seller account — keep the admin list short.
5. **`DATA_ENCRYPTION_KEY` rotation** has no tooling yet (would need a re-encrypt script). Losing the key makes encrypted fields unreadable — store it in a password manager.
6. Error logs from the AI provider can include the customer message being processed.
7. Courier labels fetched from couriers (`labelFileId`) are not deleted by "Delete customer data".
8. Legal pages are drafts (see `/privacy`, `/terms`).

## 9. Pre-launch checklist

- [ ] **Rotate every token** that was ever pasted into chat, a screenshot or a dev machine: Meta app secret + WhatsApp/Instagram tokens, courier API keys, JazzCash/Stripe keys, SMS gateway auth, Resend key, the MongoDB user password.
- [ ] Set **`JWT_SECRET`** (`openssl rand -base64 48`), **`DATA_ENCRYPTION_KEY`** (`openssl rand -hex 32`, store a copy safely — never change it after launch), **`CRON_SECRET`** (`openssl rand -hex 32`).
- [ ] Set **`META_APP_SECRET`** and **`META_WEBHOOK_VERIFY_TOKEN`**; configure the webhook URLs in the Meta app.
- [ ] **Choose the Atlas region**: no Atlas region exists in Pakistan; use AWS Mumbai `ap-south-1` (matches the Vercel `bom1` function region in `vercel.json`) unless a PTA / data-protection rule requires otherwise. Update `/privacy` with the final region.
- [ ] Atlas: dedicated DB user with `readWrite` on the app database only, backups / point-in-time restore on, network access limited (Atlas private endpoint or Vercel Secure Compute when available; otherwise strong credentials + TLS).
- [ ] Production env has **no** `ENABLE_DEV_LOGIN`, `ENABLE_MOCK_COURIER_ACTIONS`, `PAYMENTS_MOCK=1`, `CHANNELS_SIMULATOR`, or `SMS_PROVIDER=console`.
- [ ] `SMS_PROVIDER=http` with a real gateway; `RESEND_API_KEY` + `EMAIL_FROM` on a verified domain.
- [ ] Create the first admin with `scripts/create-admin.mjs` (Phase 4B) and keep admin accounts to the founders.
- [ ] After deploy: `curl -sI https://<domain>/ | grep -i -E "content-security|strict-transport|x-frame"`, check securityheaders.com, open login, dashboard, inbox, a pay link and a tracking link with the browser console open (no CSP errors).
- [ ] `npm audit --omit=dev` is clean.
- [ ] Privacy policy and terms reviewed by a lawyer; remove the "Draft" notices.

# Go-Live Checklist — logins, roles & mobile

This is the production hand-off for the multi-sided marketplace: who logs in
where, how roles are assigned, and the state of the mobile apps.

## 1. The four logins (all real)

| Role | How they sign in | What opens | Gate |
| --- | --- | --- | --- |
| **Buyer** (client) | `/sign-in` (Clerk) | Buyer hub: saved cars, price alerts, messages | Clerk session |
| **Dealer / yard / vendor** | `/sign-in`, then `/sell/become-seller` to become a seller | Seller dashboard: inventory, leads, analytics, billing, profile | Clerk session + `role=dealer` |
| **B2B importer** | `/sign-in`, then `/export/register` (admin verifies) | Export desk: inquiries, documents, watchlist | Clerk session + `role=b2b_importer` |
| **Admin** | `/admin-login` (PIN) | Admin panel: moderation, users, dealers, revenue, catalog, banners, audit | `ADMIN_PIN` → signed cookie |

Each login now resolves the **real** signed-in user's role and opens that
role's dashboard (`getDashboardRole()` in `src/lib/data/users.ts`). Roles live
in Clerk `publicMetadata.role` (source of truth) and are mirrored to the DB
`users.role`.

## 2. Flip off "showcase mode" for production

Today the app runs with **`OPEN_DASHBOARDS=true`**, which holds every dashboard
open (no login) so the app can be demoed. **For production, set it to
`false`** (or remove it):

```
OPEN_DASHBOARDS=false
```

With it off: dashboards require a Clerk login, `/admin/*` requires the admin
PIN, and every API `isAdminAllowed()` / role check enforces real roles.

## 3. Assign roles

- **Dealers self-onboard**: a signed-in user visits `/sell/become-seller`,
  submits their yard details → `POST /api/dealer/onboard` creates their dealer
  record and flips their role to `dealer` (DB + Clerk). Their next dashboard
  load is the seller area.
- **B2B importers**: register at `/export/register`; an admin approves them in
  `/admin/dealers` / B2B verifications, which sets `role=b2b_importer`.
- **Admin can change any role** from `/admin/users`.
- **First admin**: set `ADMIN_PIN` and `ADMIN_SESSION_TOKEN` in env; log in at
  `/admin-login`. To also give a Clerk user the `admin` role, set
  `publicMetadata.role = "admin"` in the Clerk dashboard.

## 4. Required env for production

```
# Auth
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_...
CLERK_SECRET_KEY=sk_live_...
CLERK_WEBHOOK_SECRET=whsec_...        # user → DB sync
# Admin
ADMIN_PIN=<strong-pin>
ADMIN_SESSION_TOKEN=<random-secret>
# Database
DATABASE_URL=postgres://...           # Neon (or any Postgres)
# Mode
OPEN_DASHBOARDS=false
# Markets — one deployment serves the UAE and India (see section 7)
NEXT_PUBLIC_APP_URL=https://dxbmotors.ae
NEXT_PUBLIC_MARKET_HOSTS=AE=dxbmotors.ae,IN=motorsindia.in
# Email (SMTP or RESEND_API_KEY) — leads, orders, quotes, saved-search alerts
SMTP_HOST=   SMTP_PORT=587   SMTP_USER=   SMTP_PASS=
SMTP_FROM=DXB Motors <leads@dxbmotors.ae>          # UAE sender
SMTP_FROM_IN=Motors India <leads@motorsindia.in>   # India sender
LEADS_NOTIFY_EMAIL=                   # ops fallback recipient
# WhatsApp alerts (Meta Cloud API) — optional
WHATSAPP_PHONE_NUMBER_ID=   WHATSAPP_ACCESS_TOKEN=
# Payments (Stripe) — see section 8
STRIPE_SECRET_KEY=   STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_SILVER=   STRIPE_PRICE_GOLD=   STRIPE_PRICE_PLATINUM=            # AED prices
STRIPE_PRICE_SILVER_IN=   STRIPE_PRICE_GOLD_IN=   STRIPE_PRICE_PLATINUM_IN=   # INR prices
LISTING_FEE_ENABLED=false             # true = private sellers pay per listing
# Crons — protects both /api/catalog/sync AND /api/cron/alerts (saved searches)
CRON_SECRET=
# Optional data/imagery providers (see .env.example)
AUTO_DEV_API_KEY=   API_NINJAS_KEY=   NEXT_PUBLIC_IMAGIN_CUSTOMER_KEY=
VIN_HISTORY_API_KEY=                  # optional real vehicle-history provider
```

### Email & alerts (now wired)

- **SMTP delivery** is live in code (nodemailer). Set the `SMTP_*` vars and new
  buyer enquiries, finance pre-approvals, and saved-search digests all send in
  real time; with SMTP unset they log to the server console.
- **Saved-search alerts**: `vercel.json` schedules `/api/cron/alerts` hourly.
  Set `CRON_SECRET`; Vercel Cron sends it automatically. Off Vercel, hit that
  URL from any scheduler with `Authorization: Bearer $CRON_SECRET`.

Also: in `src/app/api/admin-login/route.ts` set the cookie `secure: true` once
you're behind HTTPS.

## 5. Mobile apps — current state (honest)

- **PWA: built and live.** `src/app/manifest.ts` + installable icons make the
  site a Progressive Web App. On Android (Chrome → Install) and iOS (Safari →
  Share → Add to Home Screen) it installs with the DXB icon, standalone window,
  and offline-safe shell. This is usable **today**.
- **Native Android / iOS store apps: scaffolded, not yet compiled.**
  `capacitor.config.ts` + `MOBILE.md` are in place, but the native projects
  have **not** been generated or built into an APK/IPA. That step needs:
  1. `npm i @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios`
  2. `npx cap add android` (needs Android Studio) and `npx cap add ios`
     (**needs a Mac + Xcode** — cannot be produced on Windows)
  3. `npx cap sync` → open in Android Studio / Xcode → build & submit.

So: the web + PWA are production-ready; the **native store binaries are one
setup pass away and require Android Studio (Android) and a Mac with Xcode
(iOS).** See `MOBILE.md` for the exact commands.

## 6. What still needs hardening before scale

- Payments run through Stripe Checkout (section 8) — add live keys and prices.
- Email (SMTP/Resend) and WhatsApp (Meta Cloud API) are wired — add credentials.
- Public write endpoints (leads, orders, quotes, valuation, reports, importer
  registration) are rate-limited per IP. The limiter is in-memory, so on
  serverless hosting it is per instance; put a shared store (e.g. Upstash)
  behind `src/lib/rate-limit.ts` before heavy traffic.
- Replace the admin PIN with Clerk `admin` role + org RBAC if you want per-admin
  audit identity (the audit log already records actions).

## 7. Two markets: UAE and India

One codebase and one database serve two fully separate storefronts.

| | UAE | India |
| --- | --- | --- |
| Brand | DXB Motors | Motors India *(placeholder)* |
| Currency | AED | INR (lakh grouping) |
| Languages | English, Arabic | English |
| Seller documents | Emirates ID + trade license | PAN card + GST certificate *(placeholder)* |
| Export / freight, instant valuation | yes | no |

- **What decides the market:** a signed-in account's home market first (an
  account belongs to exactly one market, fixed at sign-up), then the domain,
  then the visitor's country choice. Admins can switch market in the console.
- **Domains:** point both domains at the same deployment and list them in
  `NEXT_PUBLIC_MARKET_HOSTS`. Links in emails, WhatsApp messages and payment
  return pages then go to the right market's site.
- **Isolation:** every car, dealer, lead, order, quote, conversation, review,
  alert and notification carries its market. Pages and APIs only read and
  write the active market's rows; the other market's cars return "not found".
- **All per-market values live in one file:** `src/lib/market.ts` (brand,
  currency, plan prices, fees, documents, support contacts). The India values
  marked `TODO(client)` are placeholders to confirm before launch: brand name,
  domain, support email and phone, plan and add-on prices, lead fees
  (₹499 / ₹999 / ₹1,499), minimum listing price (₹20,000), identity documents,
  finance rate, office address, and the India legal text on Terms and Privacy.
- **Clerk:** add `{"metadata": "{{user.public_metadata}}"}` to the session
  token (Dashboard → Sessions → Customize session token) so role and home
  market are read without an extra lookup.

## 8. Payments (Stripe)

1. Create the Stripe account, then **six recurring monthly Prices**: Silver,
   Gold and Platinum in AED, and the same three in INR. Paste their ids into
   the `STRIPE_PRICE_*` (AED) and `STRIPE_PRICE_*_IN` (INR) variables. India
   never falls back to the AED prices; without the INR prices, upgrades are
   simply unavailable in India.
2. Add a webhook endpoint `https://<your domain>/api/webhooks/stripe` for the
   events `checkout.session.completed` and `customer.subscription.deleted`,
   and put its signing secret in `STRIPE_WEBHOOK_SECRET`.
3. A plan only changes after Stripe's signed confirmation reaches the webhook.
   The dealer's billing page lists only that dealer's own payments.
4. Optional per-listing fee for private sellers: `LISTING_FEE_ENABLED=true`.
   The fee is the greater of a flat minimum (`LISTING_FEE_MIN_AED`, default
   100; `LISTING_FEE_MIN_INR`, default 999) and `LISTING_FEE_PERCENT` (default
   0.95) of the asking price, charged in the listing's own currency. An unpaid
   listing stays a draft; the seller can pay later by opening it and pressing
   Publish.

Stripe support for INR card payments depends on the Stripe account's country
and Indian regulations (for example, recurring-payment mandates). Confirm with
Stripe that the account can charge INR subscriptions before launch.

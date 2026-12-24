# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Marina FC's website and operations system: a React/Vite static site (deployed free to GitHub Pages) backed entirely by Supabase (Postgres + Auth + Storage + pg_cron), with no custom server and no Edge Functions in normal operation. The project grew far past the "informational only, no backend" description in README.md — booking, payments (Razorpay), an admin dashboard, a parent portal, academy fee invoicing, Zoho CRM/Books sync, and refunds are all live, business-logic-in-the-database features. Treat the migration files under `supabase/migrations/` and `docs/BOOKING_SETUP.md` as the source of truth over the README for anything backend-related.

Core content rule throughout the project: never invent data (prices, schedules, testimonials, coach names, ratings, fake availability). Unconfigured values render as an explicit "coming soon" / "to be announced" state instead.

## Commands

```bash
npm install
npm run dev        # local dev server at http://localhost:5173/marina-fc/ (base path matches GitHub Pages sub-path)
npm run build       # tsc --noEmit, then vite build (per-route static HTML, sitemap, robots.txt)
npm run preview     # serve the production build locally
npm run check       # scripts/check-dist.mjs — post-build verification (see below)
npm run art         # scripts/generate-art.mjs — regenerate placeholder SVG illustrations
npm run setup:env   # scripts/setup-backend-env.mjs — turns RAZORPAY_* / CHANNEL_* from .env into supabase/.generated/backend_setup.sql (Vault + config rows); --apply runs it with psql
```

There is no JS/TS unit test runner or lint script configured; `tsc --noEmit` (part of `npm run build`) is the only static check on the frontend.

`npm run check` (scripts/check-dist.mjs) verifies, against the built `dist/`:
- every asset referenced in `index.html` exists and respects the base path
- no `localhost` leaked into the bundle (it explicitly excludes known-benign internal references from react-router / supabase-js)
- every route in `src/config/routes.ts` produced its own static HTML with a unique `<title>`, canonical link, and correct script/stylesheet tags
- `404.html` exists and `sitemap.xml` lists every indexable route

### Backend (Postgres) tests

Business logic lives in SQL, so the real tests are shell scripts that run against a live Postgres database with migrations applied (not mocked):

```bash
# against a local/dev Postgres (PGHOST/PGPORT/PGUSER env vars, db name defaults to `mfc`)
bash supabase/tests/run_tests.sh            # core booking-engine checks (incl. an 8-way concurrent race)
bash supabase/tests/run_phase1_tests.sh     # phase-1 rules: logins, cricket, 24h, weekday coaching, pay-at-venue
bash supabase/tests/run_payment_tests.sh    # 40% advance: hold, demo payment, balance collection
bash supabase/tests/run_price_tests.sh      # price slab: 7v7/5v5 sharing, weekday/weekend, offers, admin perms
bash supabase/tests/run_reschedule_tests.sh
bash supabase/tests/run_razorpay_tests.sh
bash supabase/tests/run_refund_tests.sh
bash supabase/tests/run_zoho_tests.sh       # Zoho stubbed
bash supabase/tests/run_books_tests.sh
bash supabase/tests/run_channels_tests.sh
bash supabase/tests/run_leads_tests.sh
bash supabase/tests/run_sync_tests.sh       # slot sync with other apps (webhook out, channel_ingest in)
bash supabase/tests/run_parent_link_tests.sh # parents linking their own children (migration 032)
bash supabase/tests/run_names_tests.sh       # student / parent names saved with capitals, abbreviations kept (033, 034)
```

Some suites re-apply earlier migrations at the start (e.g. 017/018), which overwrites later redefinitions of the same functions — when a migration redefines a function an old suite re-applies, add that migration to the suite's list (the razorpay and refund suites list 026 for this reason).

Each script sets role to `anon` / `authenticated` (with a JWT claim set via `set_config`) / `service_role` to exercise Row Level Security as each actor would see it, and resets relevant tables at the start. Needs `psql` and a Postgres with the migrations applied in order after `00_stub.sql` (no psql/Docker on the dev machine: an embedded Postgres plus a small node `psql` stand-in has been used). Run a single script directly with psql env vars when iterating on one migration's logic rather than the whole suite.

## Architecture

### Frontend: config-driven static site + lazily-loaded app modules

Nearly every piece of copy, contact info, and feature flag lives in `src/config/*.ts` (see README.md §2 for the full file list) — change content there, not in components. `src/config/routes.ts` is the single source for path, nav label, and SEO title/description; it drives the router (`src/App.tsx`), the nav (`src/config/navigation.ts`), the sitemap, and the per-route static HTML written by the Vite `seoPlugin` in `vite.config.ts`.

`vite.config.ts` does unusually much at build time: it reads `src/config/{deploy,brand,contact,seo,routes}.ts` to inject per-page `<title>`/meta/canonical/OG/JSON-LD tags, writes a real `index.html` for every route (so GitHub Pages serves indexable, crawlable pages with no server-side routing), emits `sitemap.xml` and `robots.txt`, and writes `404.html` for unknown paths. Adding a route means updating `src/config/routes.ts`, adding `src/pages/<Name>.tsx`, and adding a `<Route>` in `src/App.tsx` — all three, or `npm run check` will fail.

Routes split into three shells:
- Public marketing pages (Home, About, Academy, Arena, Facilities, Tournaments, Events, Gallery, Contact, Coaches, Reviews, Careers, Policy) — rendered inside `Layout` (nav + footer), eagerly bundled.
- `/book`, `/account`, `/careers`, `/admin`, `/parents`, policy pages — code-split with `React.lazy`, so visitors who only read the site never download booking/admin/payment code.
- `/admin` and `/parents` are mounted **outside** `Layout` (no public nav/footer/booking CTAs) — they are distinct app-style screens.

`src/features/` is a placeholder for not-yet-built, feature-flagged modules declared in `src/config/features.ts` (bookings/academy/tournament-hub/business as originally envisioned). In practice booking, academy, and payments were built directly under `src/lib/`, `src/components/`, and `src/pages/` instead of as isolated `src/features/` modules — don't be surprised that the folder is mostly just its own README.

### Backend: logic lives in Postgres, not in app code or Edge Functions

`supabase/migrations/NNN_*.sql` are applied in strict numeric order (001–025); `supabase/setup_all.sql` concatenates them for a one-shot paste. Each migration is additive and documented with its own section in `docs/BOOKING_SETUP.md` — read that file before changing booking, payment, academy, Zoho, or refund behavior; it explains the actual business rules (advance-payment percentages, cancellation cutoffs, price slabs, batch fees, etc.) that the SQL encodes.

Key architectural decisions to preserve:
- **RLS-first**: `anon`, `authenticated`, and `service_role` all hit the same tables under Row Level Security; admin-only access is gated by membership in `admin_users` (`owner` vs `staff` roles), not by a separate API layer.
- **Payments happen in the database, not in a server you maintain.** Since migration 017, Razorpay order creation (`pay_start`), signature verification (`pay_verify`), and reconciliation of abandoned payment windows (`pay_reconcile`, also via pg_cron) are all SQL functions using the `http` and `pgcrypto` extensions. The Razorpay Key Secret is kept only in Supabase Vault, never in frontend code or an env var. The files under `supabase/functions/` (`create-booking`, `verify-payment`, `razorpay-webhook`) are the **old**, now-unused Edge Function approach — don't extend them; extend the SQL functions instead.
- **Demo vs. live payments**: `payment_config.mode` toggles between a simulated checkout (`DemoCheckout.tsx`, nothing charged) and real Razorpay. Going live is a data change (set `razorpay_key_id`, store the secret in Vault), not a code change.
- **Zoho CRM/Books sync is one-way (site → Zoho)**, scheduled via pg_cron and also triggerable from Admin → Settings. It degrades gracefully: a Zoho-rejected picklist value is dropped rather than failing the whole record; a record that fails 5 times waits for manual "Sync now".
- **Refunds** (migration 025) compute a rule-based suggested amount (cancellation cutoff, no-show, hold-expiry, academy pre-month) but let the owner adjust it (never above what remains); only the owner (not staff) can trigger an actual Razorpay refund API call — cash/UPI/bank refunds are recorded only.
- **Online service charge** (migration 026): `business_settings.online_fee_percent` (2) is a plain % added to anything paid online — the turf advance (`bookings.service_charge`, `payment_transactions.service_charge`; `amount_paid` and the venue balance count the advance only) and academy invoices (`fee_invoices.online_fee`). `_booking_json` is now a wrapper over `_booking_json_core` that adds `service_charge`; don't redefine it by re-running old migrations on a live DB without re-running 026.
- **Slot sync with Playo/District/TurfTown** (migration 026): they have no venue API, so it goes through a channel manager (Kredam) or automation. Out: triggers on `bookings` / `blocked_slots` fill `channel_events`, `channel_flush()` (pg_cron) POSTs HMAC-signed JSON to `channel_config.webhook_url`. In: `channel_ingest(secret, event)` (anon-callable, secret in Vault as `channel_secret`) turns other apps' bookings into `blocked_slots` rows; a clash with our own booking is logged as `slot.conflict`. The payload format is ours and has not been checked against Kredam's real API. Admin UI: `ChannelCard.tsx`.
- **No fake availability/pricing ever**: before Supabase is configured, `/book` shows "Online booking is being set up" rather than any placeholder slots or prices.

### Frontend talks to Postgres directly

`src/lib/booking/`, `src/lib/academy/`, `src/lib/payments/razorpay.ts`, and `src/lib/zoho.ts` are thin clients calling Postgres RPCs/tables via `@supabase/supabase-js` (configured in `src/config/backend.ts` / `VITE_SUPABASE_*` env vars) — there is intentionally no custom backend API to keep in sync with the database; the database functions and RLS policies are the API contract. When adding a feature, prefer adding a SQL function + RLS policy (new migration file, next number) and a corresponding typed client function, over adding application-layer logic that duplicates rules already enforced in Postgres.

### Admin and parent surfaces

`src/components/admin/*Tab.tsx` are the Admin dashboard's tabs (Overview, Today, Bookings, Availability, Pricing, Students, Fees, Leads, Customers, Media, News, Reports, Settings, Refund panel, Zoho card) — each owns its own data fetching against Supabase. `src/components/parents/FeeCheckout.tsx` and `src/pages/Parents.tsx` form the separate "MFC Parents" installable PWA (own manifest `parents.webmanifest`) for parent fee payment, photos, reports, and news.

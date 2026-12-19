# Marina FC booking system: setup

Until these steps are done the /book page shows "Online booking is being set up". No fake availability or payments are ever shown.

## 1. Supabase
1. Create a project at supabase.com (region: Mumbai).
2. SQL editor: run `supabase/migrations/001_schema.sql`, `002_logic.sql`, `003_security.sql`, `004_seed.sql` in order. Optional: `005_cron_optional.sql` (needs pg_cron; holds also release lazily without it).
3. Review the **placeholder defaults** in 004_seed.sql and change them in Admin → Settings: opening hours 06:00–23:00, football max 4 h, cancellation 24 h / 100% refund (football), pickleball 2 h / 0%, terms text.
4. Project Settings → API: copy the URL and the **anon** key into `src/config/backend.ts` (or VITE_ env vars). Never use the service-role key in the frontend.
5. Authentication → URL configuration: add your site URL. Disable public sign-ups (Authentication → Providers → Email → "Allow new users to sign up" off).

## 2. Admin login
1. Authentication → Users → Add user (email + password).
2. SQL editor, using that user's email: `supabase/admin_setup.sql` (inserts them into `admin_users` as `owner`). Staff accounts use role `staff` (can manage bookings and blocks; cannot change prices, hours or the protected coaching window).
3. Sign in at `/admin`.

## 3. Edge Functions and Razorpay
```
supabase functions deploy create-booking verify-payment razorpay-webhook
supabase secrets set RAZORPAY_KEY_ID=... RAZORPAY_KEY_SECRET=... RAZORPAY_WEBHOOK_SECRET=... ALLOWED_ORIGINS=https://poojanila957.github.io
```
Razorpay dashboard: get API keys (test first); enable UPI, cards, netbanking; **auto-capture on**; add a webhook `https://<project>.supabase.co/functions/v1/razorpay-webhook` with events `payment.captured` and `payment.failed` and your webhook secret. A booking is confirmed only after the server verifies the payment signature and amount. If keys are missing, paid bookings are refused with a clear message (free pickleball still works).

## 4. Optional
- Email: set RESEND_API_KEY and EMAIL_FROM. WhatsApp: add the number in `src/config/contact.ts` (wa.me link) for the customer button; set WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID for Business API messages (hook in `_shared/lib.ts`).
- Second court: insert a row into `courts`; availability spans all active courts of a sport.
- Make pickleball paid: Admin → Pricing → Pickleball rate > 0.

## 5. Tests
`bash supabase/tests/run_tests.sh` (PGHOST/PGPORT/PGUSER, db `mfc`) runs 90 database checks including the 12 required cases and an 8-way concurrent race.

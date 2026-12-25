# Marina FC booking system: setup

Until these steps are done the /book page shows "Online booking is being set up". No fake availability or payments are ever shown.

## 1. Supabase
1. Create a project at supabase.com (region: Mumbai).
2. SQL editor: run `supabase/migrations/001_schema.sql`, `002_logic.sql`, `003_security.sql`, `004_seed.sql`, `006_customer_accounts.sql`, `007_advance_payment.sql`, `008_price_slab.sql`, `009_half_turf_blocks.sql`, `010_academy_coaching_hours.sql`, `011_customer_reschedule.sql`, `012_academy_admin.sql`, `013_parent_portal.sql`, `014_batches_fees_reminders.sql`, `015_leads.sql`, `016_job_applications.sql`, `017_razorpay.sql`, `018_no_gst_online_fee.sql`, `019_terms_coaching_hours.sql`, `020_zoho_crm.sql`, `021_zoho_books.sql`, `022_booking_channels.sql`, `023_trial_leads.sql`, `024_books_due_date.sql`, `025_refunds.sql`, `026_service_charge_channels.sql`, `027_kredam_manual_mode.sql`, `028`, `029` and `030_stack_offers.sql` in order (or paste `supabase/setup_all.sql` once). Optional: `005_cron_optional.sql` (needs pg_cron; holds also release lazily without it).
3. 006 sets the phase-1 rules: open 24 hours on a 30-minute grid, turf (football + cricket) minimum 1 hour, pickleball minimum 30 minutes, turf coaching Mon–Sat 4:30–6 PM and Sunday 5–6 PM, bookings confirmed instantly and paid at the venue. Prices are still placeholders (Admin → Pricing).
4. Project Settings → API: copy the URL and the **anon** key into `src/config/backend.ts` (or VITE_ env vars). Never use the service-role key in the frontend.
5. Authentication → URL configuration: Site URL = the live website (`https://antokings.github.io/MarinaFC`) and the same address followed by `/**` as a Redirect URL. **If the address a customer requests a reset from is not in this list, Supabase sends them to the Site URL instead, which is how reset links ended up on an old GitHub address.** Remove old GitHub URLs once the move is done. `npm run setup:auth-emails` can set this for you (see "Auth emails" below).
6. Customers create their own accounts, so keep **Allow new users to sign up ON** (Authentication → Providers → Email). "Confirm email" ON means customers click a link before their first login; turn it OFF for the simplest start. An account only becomes an admin when it is added to `admin_users` (step 2 below), so sign-ups can never reach the dashboard.

### Advance payment (007)
007 adds the payment rule: customers pay **40% online as an advance** to confirm (the slot is held for 10 minutes while they pay) and **60% at the venue** before play. Staff press **Balance collected** in Admin → Bookings.
- The advance share is `court_settings.advance_percent` per sport (40 by default; 0 = pay everything at the venue).
- `payment_config.mode = 'demo'` (default): the checkout is a simulation (UPI / card / netbanking screens, nothing is charged, no card or UPI details leave the browser; transactions are stored with provider `demo`).
- Real payments later: deploy the Edge Functions in step 3, set `payment_config.mode = 'razorpay'` (the demo payment then refuses to run) and switch the checkout screen to Razorpay's.

### Price slab (008)
- The turf is one court group with three bookable courts: **Full turf (7v7)** covering both halves, and **Half turf A / B (5v5)**. Two 5v5 games can run side by side; a 7v7 booking needs both halves free. The database's exclusion constraint (group + overlapping units + time) makes double booking impossible.
- Prices live in `price_rules` (Admin → Pricing → Price table): per sport/size, weekday or weekend (Sat + Sun), a time band, a price per hour and per 30 minutes. Whole hours are priced at the band they start in; a remaining half hour uses the 30-minute price.
- `offers` (Admin → Pricing → Offers) give an automatic % off by play date. The inaugural 20% runs 21 Dec 2026 – 30 Dec 2026 (migration 026). With a promo code too, the bigger discount wins.
- A block on one half blocks 7v7 at that time but leaves the other half bookable.

## 2. Admin login
1. Authentication → Users → Add user (email + password).
2. SQL editor, using that user's email: `supabase/admin_setup.sql` (inserts them into `admin_users` as `owner`). Staff accounts use role `staff` (can manage bookings and blocks; cannot change prices, hours or the protected coaching window).
3. Sign in at `/admin`.

## 3. Edge Functions and Razorpay (later phase: not needed while the demo checkout is used)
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
`bash supabase/tests/run_tests.sh` (PGHOST/PGPORT/PGUSER, db `mfc`) runs 90 core-engine checks including an 8-way concurrent race; `bash supabase/tests/run_phase1_tests.sh` runs 58 checks of the phase-1 rules (logins, cricket, 24 h, weekday coaching, pay at venue); `bash supabase/tests/run_payment_tests.sh` runs 27 checks of the 40% advance (hold, demo payment, balance collection, demo switch-off); `bash supabase/tests/run_price_tests.sh` runs 54 checks of the price slab (7v7/5v5 sharing, weekday/weekend and pickleball time bands, offer, admin permissions).

## Academy, parents, fees and news (migration 012)

- **Students & parents** (admin → Academy): add each child, then the parent's email. That email is the parent's login for the parent portal; a parent only ever sees their own children.
- **Photos / Progress documents**: files go to the private Storage bucket `academy` (path `media/<id>/<file>`). Each file is tagged with the children in it; only those children's parents can open it (Storage policy `academy_parent_read`, short-lived signed links).
- **Fees & invoices**: set the monthly fee per programme and the invoice details (name, address, GSTIN, GST %, due day) in Settings. "Create invoices" bills every active student once a month. "Record a payment" covers money received before an invoice existed. "PDF" opens a print-ready invoice (browser → Save as PDF). "Zoho" copies the invoice details for Zoho Books; type the Zoho number back in the table. CSV export can be imported into Zoho Books.
- **News & offers**: tournaments, corporate offers, events and news, shown on the website (home, Tournaments, Events) and/or the parent portal between the chosen dates. Images go to the public bucket `news`.
- **No-show**: Bookings → open a booking → Mark no-show (on or after the game day).
- **Admin logins**: Settings → Admin logins (owner only). The person signs up on the website first, then the owner gives them staff or owner access.

## Parent portal and parents' app (migration 013)

- Address: `/parents/`. Linked from the footer and the phone menu.
- A parent creates their account ("Create account") with the email the admin added under Students & parents, then logs in. Other emails see "not linked to a child yet".
- "Keep me logged in" (ticked by default) keeps the login on that device; unticked, it ends when the browser or app closes. The same box is on the customer login.
- Tabs: Home (children, fee due, latest photos, news for parents), Photos (view, download one or all), Reports (progress documents), Fees (pay online, invoice / receipt PDF).
- Fee payment is a DEMO checkout while `payment_config.mode = 'demo'` (nothing charged); it marks the invoice paid "online" with a DEMO reference. Razorpay replaces it later.
- Installing from `/parents/` gives the "MFC Parents" app (its own manifest `parents.webmanifest`), which opens straight to the portal.

## Batches, fees and reminders (migration 014)

- Weekday batch (Mon–Fri): U-8 & U-10 4:30–5:30 PM, U-12 & U-14 5:30–6:30 PM, ₹3,500 / month. Weekend batch (Sat–Sun) 5–6 PM, ₹2,500 / month. Each child is in one batch only. No GST.
- Each student has a batch (`students.plan`); fees, due day (10th) and reminder days (5, 7, 10) are in Admin → Settings.
- `academy_tick()` raises every active student's invoice once on/after the 1st and adds a reminder for each unpaid invoice on each reminder day. It runs whenever the admin or a parent opens their portal, and daily at 00:05 IST via pg_cron if that extension is enabled (Database → Extensions → pg_cron, then run 014 again).
- Reminders show in the parent app now (`fee_reminders`, channel `app`). Email and WhatsApp channels are added when those services are connected.
- Turf coaching blocks: Mon–Fri 4:30–6:30 PM, Sat–Sun 5–6 PM.

## Registrations and enquiries (migration 015)

- The academy registration form and the contact enquiry form save to `leads` (via `submit_lead`, open to visitors, max 5 per phone number per hour, hidden bot trap), then open WhatsApp / email as before. The visitor sees a reference number.
- Admin → Enquiries: new / contacted / trial booked / joined / closed, team notes, call / WhatsApp / email buttons, CSV export. "Add as student" turns a registration into a student with the parent's email as their portal login.
- Only admins can read them.

## Coach job applications (migration 016)
- Public page **/careers** ("Coach with us", linked from the Coaches page and the footer): name, phone, email, role, licence, years, area, about, and a CV (PDF/Word/JPG/PNG, max 5 MB).
- CVs go to the **private** `resumes` bucket. Visitors can only add a file under `applications/<random id>/`; they cannot list, open, replace or delete anything. Only admins can open CVs (10-minute links).
- Applications appear in **Admin → Enquiries** (filter "Coach applications") with Call, WhatsApp, Open CV, Email, notes and statuses New → Contacted → Interview → Hired / Closed.

## Real online payments: Razorpay (migration 017)
- Used for the 40% turf booking advance and academy fee invoices. Customers pay in Razorpay's own window (UPI, cards, netbanking, wallets).
- No Edge Functions and no service-role key: the database creates the Razorpay order (`pay_start`), checks Razorpay's signature (`pay_verify`) and catches payments whose window closed early (`pay_reconcile`, also every 5 minutes with pg_cron). It uses the `http` and `pgcrypto` extensions (017 turns them on).
- The **Key ID** is public and stored in `payment_config.razorpay_key_id` (017 sets the test key). The **Key Secret** lives only in Supabase Vault. Save it yourself in the SQL Editor:
  ```sql
  select vault.create_secret('PASTE_KEY_SECRET_HERE', 'razorpay_key_secret');
  select public._sync_pay_mode();
  ```
  Until that secret exists the site keeps the demo checkout. Check with `select public.payment_mode();` (→ `razorpay`).
- Going live: `update payment_config set razorpay_key_id = 'rzp_live_…' where id = 1;` and replace the secret with
  `select vault.update_secret((select id from vault.secrets where name = 'razorpay_key_secret'), 'LIVE_SECRET');`
- If a booking's hold ran out before the money arrived, it is marked `refund_due`; refund it from the Razorpay dashboard.
- The old files in `supabase/functions/` are not used.

## No GST + online payment charge (migration 018)
- GST is off for academy fees (Marina FC is not under GST): 0%, no GSTIN on invoices.
- No extra charge of our own on online payments (`online_fee_percent` = 0): NPCI does not allow passing UPI charges to customers. Use Razorpay's Convenience Fee model (ask Razorpay support to switch it on); any fee Razorpay adds is saved as `online_fee` and printed on the receipt.

## Zoho CRM sync (migration 020)
- One way, website → Zoho, within a minute (pg_cron job `mfc-zoho-sync`), or press **Sync now** in Admin → Settings → Zoho CRM.
- Leads: website enquiries, academy registrations, coach applications. Accounts: one per family (parent email). Contacts: parents, linked to the family. Deals: one per student (batch, programme, monthly fee as Amount, Closed Won = active/paused, Closed Lost = left, fees due and last paid in the description).
- Only the Marina FC org (`zoho_config.org_id` = 60081461217, India data centre) is used: every call sends `X-CRM-ORG`, and connecting is refused unless Zoho reports that org.
- Connect (owner only): api-console.zoho.in → Add Client → Self Client → copy Client ID and Secret → Generate Code with scope `ZohoCRM.modules.ALL,ZohoCRM.org.READ,ZohoBooks.contacts.ALL,ZohoBooks.invoices.ALL,ZohoBooks.customerpayments.ALL,ZohoBooks.settings.ALL`, 10 minutes, Marina FC org for CRM and Books → paste all three in Admin → Settings → Zoho CRM → Connect. They are kept only in Supabase Vault (`zoho_client_id`, `zoho_client_secret`, `zoho_refresh_token`). Then press **Copy all existing records** once.
- Workflows in Zoho are not triggered by the sync. If Zoho rejects a picklist value, that field is left out and the record still saves. After 5 failed tries a record waits for **Sync now**.
- Test: `supabase/tests/run_zoho_tests.sh` (Zoho stubbed).

## Zoho Books (migration 021)
- Owner: Admin → Settings → Zoho → Books Organization ID → Turn on Books (checked against the orgs the Zoho login can open).
- Each fee invoice → Books invoice for the first parent (customer matched by email, else created), item "Academy monthly fee", no tax, reference = MFC number, marked Sent; the Books number is written back to the invoice's Zoho number. Edits before payment update it; paid → customer payment (cash / creditcard / banktransfer for UPI and online, Razorpay id as reference); cancelled → void.
- Invoices that already had a Zoho number typed in by hand are skipped. "Copy all existing records" also sends earlier invoices.
- Test: `supabase/tests/run_books_tests.sh`.

## Bookings from other apps + bookings in Zoho (migration 022)
- Playo, District and TurfTown don't give venues an open API (checked 22 Dec 2026). Until a partner API or a channel manager (e.g. Kredam) is set up, staff enter those bookings in Admin → Bookings → New booking → "Booked via", with the app's booking ID and amount. The slot is blocked on the website at once; block it in the other apps by hand.
- bookings.source: website / walk-in / playo / district / turftown / hudle / other; bookings.external_ref = the app's booking ID (duplicate IDs refused).
- Every confirmed booking (and a later cancellation) goes to Zoho CRM: customer → Contacts, booking → Deals (Closed Won / Closed Lost, amount, date, source). Unpaid holds are not sent.
- Test: `supabase/tests/run_channels_tests.sh`.
- Free-trial requests (academy form with "free trial" ticked, or an enquiry about a free trial) show in Zoho Leads with Company "Free trial request" (migration 023).
- Invoices raised after their due date (e.g. made on the 22nd, due the 10th) go to Books with the due date moved to the invoice date, because Books refuses an earlier one (migration 024).

## Refunds (migration 025)
- Admin → Bookings → Manage, or Admin → Fees → Refund. Only the owner login can send a refund; staff see the suggestion.
- The suggested amount follows the rules: turf advance back if cancelled 24h+ before start (court settings), nothing later; pickleball advance not refunded; no-show not refunded; paid after the hold ran out → all back; academy fee back only before the month starts. The owner can change the amount (never above what is left).
- "Razorpay (same card / UPI)" calls Razorpay's refund API, so the money goes back to the original payment method (5–7 working days). Cash / UPI / bank / app are only recorded.
- Refunding a booking cancels it and frees the slot. Fee refunds are posted to Zoho Books as a refund of the Books payment.
- Run `bash supabase/tests/run_refund_tests.sh` (56 checks).

## Offers add up (migration 030)
- Every running offer applies to a play date, not just the biggest: Inaugural 20% + Christmas 10% = 30% off (capped at 100%). The booking page lists each offer and each deduction. A promo code is not stacked: the bigger of the combined offers and the promo wins.
- The stored booking label reads e.g. "Inaugural offer + christmas 30%".

## 2% online service charge, venue name, offer date (migration 026)
- A plain **2%** is added to anything paid online: the turf advance (40% of the price) and academy fee invoices. `business_settings.online_fee_percent` (Admin → Settings → Invoice details, owner only; 0 turns it off). Paying at the venue has no charge.
- Turf: the checkout, the Razorpay window, the receipt and "My bookings" show advance + charge. `bookings.service_charge` keeps it; `amount_paid` and the balance due at the venue count the advance only. The charge is not refunded on a normal cancellation, but the owner can include it in a refund (limit = advance + charge), and it is refunded in full when the payment arrived after the hold ran out.
- Academy: unpaid invoices show "Service charge (2%), only if paid online" and "Payable online"; paid ones show the amount charged.
- Invoice / policy name is **Marina FC - Marina Arena Mugalivakkam**. The inaugural 20% offer now ends **30 Dec 2026** (Admin → Pricing → Offers to change).

## Slots in step with Playo, District, TurfTown (migration 026)
None of those apps gives venues an API, so this works through a channel manager (Kredam or similar) or a small automation (Zapier / Make / n8n) that you connect once.
- **Out**: every slot taken or freed on this site (hold, confirmed booking, cancel, expiry, reschedule, admin block) is queued in `channel_events` and POSTed within a minute (pg_cron) to the webhook URL, as JSON signed with header `X-MFC-Signature` (HMAC-SHA256 of the body, key = shared secret). Failed sends are retried (5 tries) in order; Admin → Settings → Other apps shows the queue and "Send now / retry failed".
- **In**: the other apps call `POST <supabase url>/rest/v1/rpc/channel_ingest` (header `apikey` = the public anon key) with `{"p_secret": "...", "p_event": {"action": "taken"|"released", "source": "playo", "external_ref": "<their booking id>", "sport": "football", "court": "football-half-a", "start": "2026-12-29T18:00:00+05:30", "end": "..."}}`. A taken slot becomes a block here (same ref again = update, "released" = remove). If it clashes with one of our bookings nothing is blocked and a red **DOUBLE BOOKING** line appears in Admin → Settings → Other apps.
- Set it up: Admin → Settings → Other apps (owner), or put `CHANNEL_WEBHOOK_URL` and `CHANNEL_SECRET` in `.env` and run `npm run setup:env`.
- Not verified against Kredam's real API (no public documentation was found); the message format above is ours, so Kredam or the automation has to be mapped to it.
- Test: `bash supabase/tests/run_sync_tests.sh` (55 checks, webhook stubbed).

## Secrets from .env (Razorpay, other apps)
`cp .env.example .env`, fill `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` (and optionally `CHANNEL_*`), then `npm run setup:env` and paste `supabase/.generated/backend_setup.sql` into the Supabase SQL Editor (or `npm run setup:env -- --apply` with `SUPABASE_DB_URL` set and `psql` installed). The Key ID goes to `payment_config`, the Key Secret to Supabase Vault, and the site switches from demo to Razorpay (`select public.payment_mode();` → `razorpay`). Re-run it to rotate keys. Delete the generated file afterwards.

## Kredam manual mode (migration 027)
- Checked 23 Dec 2026: kredam.in publishes no API, webhook, iCal or Zapier. Kredam links Playo, Hudle, District, KheloMore and TurfTown through venue logins and its dashboard ("blocking a slot closes it everywhere at once"). Whether it can take a feed from your own website is **not stated**; ask Kredam (WhatsApp +91 79887 07297, hello@kredam.in).
- Until Kredam offers a link: Admin → Settings → Other apps → **Turn on Kredam to-do** (owner). Every slot taken or freed on this site or at the counter (booking, cancel, reschedule, admin block) appears as BLOCK / FREE. Staff do it in the Kredam dashboard, then press **Done in Kredam**. A hold that expired, or a booking made and cancelled before anyone acted, cancels out and never shows.
- Bookings from Playo / District / TurfTown / Hudle are still entered here by staff (Bookings → New booking → Booked via); Kredam already blocks the other apps for those.
- If Kredam later gives a webhook, use the webhook address and shared secret in the same card (026); manual mode switches off when a webhook address is saved.

## 029 – Pay the balance online

After the advance is paid, the customer can pay the rest of the booking online from **My bookings → "Pay ₹… balance online"** (only when payments are in Razorpay mode). The same **Online service charge %** (Admin → Settings) is added on top, so a ₹3,840 balance at 2% is a ₹3,916.80 payment.

- `payment_transactions.purpose` is `advance` (default) or `balance`; `bookings.balance_service_charge` holds the charge paid on the balance (`service_charge` stays the advance's).
- `pay_start('balance', booking_id)` only works for a confirmed booking with the advance paid, a balance left, and a slot that hasn't ended. After payment the booking is `paid` and admin **Collect balance** no longer applies.
- Paying at the venue (cash / UPI to the venue's own account) is unchanged and carries no service charge.
- The refund quote treats the balance's service charge as returnable by the owner, never part of the suggested amount. Razorpay refunds use the latest paid payment, which can now be the balance one.

## 030 – Slot held as soon as a start time is selected
Like cinema seat locking: when a logged-in customer (with a profile) selects a start time for a booking that needs an online advance, the front end immediately creates the `pending` booking via `customer_create_booking` (placeholder 1 player). The existing exclusion constraint makes every other customer see the slot as "On hold" until `hold_minutes` (court_settings, default 10) passes. Changing the selection cancels the old hold and takes the new one; leaving the page or `Change slot` + new pick releases it; expiry is handled by `release_expired_holds()` and pg_cron. `customer_update_hold(p_id, p_players, p_requests)` fills in players/notes before payment. The slot picker refreshes every 8 s so holds and releases show up without a reload. Free and pay-at-venue bookings are not held on selection (creating them confirms them at once).

## Branded emails (migration 031)
- Every website enquiry, academy registration (incl. free trial) and coach application is emailed to the club (Admin → Settings → Emails → "Enquiries go to", default support@marinafootballclub.com) with the Marina FC logo and a sectioned layout; Reply-To is the sender. The sender gets a thank-you with their reference number if they gave an email.
- Emails are queued in `email_outbox` and sent once a minute (pg_cron `mfc-email-flush`) through Resend. A failed one is retried up to 5 times; "Send now / retry failed" re-sends.
- Set up (owner): create a Resend account, verify the sending domain, create an API key → Admin → Settings → Emails → sender `Marina FC <no-reply@yourdomain.com>` + key → tick "Send emails" → Save → "Send a test email". The key is kept only in Supabase Vault (`resend_api_key`). Nothing is sent until this is done.
- The logo is read from `email_config.logo_url` (the site's `icons/icon-192.png`); change it there if the site moves to another domain.

## Auth emails (sign-up confirmation and password reset)
Supabase sends these, not the database, so they need their own setup (Supabase Dashboard → Authentication, or one command):
1. In Resend: verify the sending domain and create an API key (the same account as the booking emails is fine).
2. Fill the **Sign-up / password-reset emails** block in `.env` (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SITE_URL`, `RESEND_API_KEY`, `MAIL_FROM_EMAIL`).
3. `npm run setup:auth-emails` shows what will change. `npm run setup:auth-emails -- --apply` sets, on the Supabase project: Site URL and the Redirect URL list, custom SMTP (Resend, sender "Marina FC <MAIL_FROM_EMAIL>") and the branded **Reset password** / **Confirm email** templates from `supabase/auth-email-templates/`.
   By hand instead: Authentication → SMTP Settings (host `smtp.resend.com`, port 465, user `resend`, password = the API key) and Authentication → Email Templates → paste the two HTML files.
4. The Supabase built-in sender is rate limited (a few emails an hour); custom SMTP removes that limit.
- The reset link opens `/account/` (or `/parents/` from the Parents app) with a "choose a new password" form. If a link lands on another page, the site forwards it to `/account/`. An expired or already-used link shows "That link has expired…" with the reset form ready.
- The field names the script sends follow Supabase's Management API (`PATCH /v1/projects/{ref}/config/auth`); if Supabase renames one it will say so in the error.

## Two servers, one code base
| Server | Addresses | How it is built |
|---|---|---|
| Current (GitHub Pages) | `https://antokings.github.io/MarinaFC/`, `…/MarinaFC/parents`, `…/MarinaFC/admin/` | automatic on every push to `main` (`.github/workflows/deploy.yml`), base path `/<repo>/`. Locally: `npm run dev` → `http://localhost:5173/marina-fc/…` |
| Other server (go-live) | `https://go-live.marinafootballclub.com/`, `/parents`, `/admin` | `npm run build:go-live` → upload the `dist-go-live/` folder. Or GitHub → Actions → "Build go-live bundle (other server)" → Run workflow → download the `go-live-site` artifact. Base path `/` |

- `customDomain` in `src/config/deploy.ts` stays `false`; the go-live build overrides the base path and public address through `VITE_BASE` and `SITE_URL`, so the GitHub Pages build is never affected.
- The go-live server must serve each folder's `index.html` (`/admin` → `admin/index.html`, as GitHub Pages does) and use `404.html` for unknown addresses.
- Supabase Auth (password reset / sign-up links) can only send people back to addresses on its Redirect URL list: add `https://go-live.marinafootballclub.com/**` next to `https://antokings.github.io/MarinaFC/**` (`EXTRA_REDIRECT_URLS` in `.env` does this for `npm run setup:auth-emails`). The Site URL is the one the emails fall back to: keep it on the server that is live.

## 032 – Parents link their own children (Parent portal)
- A parent creates an account on the Parents app (log in → Create account), then lands on **Link your child**: child's full name, date of birth, the mobile number the academy has for the parent, relation and their name.
- **Automatic:** if the name, date of birth and a guardian phone on that child's record all match exactly one child, the parent is linked at once (a "Child linked" popup, then the child's photos, reports and fees).
- **Otherwise it waits for the office:** Admin → Students → **Parent link requests**. Pick the right child and press Link (or Reject). The parent sees the status in the portal ("Waiting for the office").
- A parent can link more children any time (Home → **Add / link another child**) and keeps each child's **medical notes** up to date. A child who isn't enrolled yet is registered from the website form ("Register a new child"); the office converts that registration into a student and the parent's email is linked automatically.
- Nobody can link by guessing: all three details must match a child already on record; 8 tries an hour per parent; every link is written to the audit log. Tests: `bash supabase/tests/run_parent_link_tests.sh`.

### Why the reset email links to our own page first
Email security scanners (Outlook / Microsoft Defender Safe Links, Gmail, antivirus) open every link in a mail before the person does. A reset link is single-use, so the scanner used it up and the person landed on \`#error=access_denied&error_code=otp_expired\`. The reset and confirmation templates now link to our site (\`<redirect address>?token_hash=…&type=recovery\`), where the person presses **Choose a new password**; only that button turns the code into a login (\`verifyOtp\`). Scanners don't press buttons. An expired or already-used link shows "This link has expired…" with the reset form ready. This needs the templates in \`supabase/auth-email-templates/\` to be applied (\`npm run setup:auth-emails -- --apply\`); until then Supabase sends its default link and the old behaviour remains.

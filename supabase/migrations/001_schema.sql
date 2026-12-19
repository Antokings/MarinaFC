-- =====================================================================================
-- Marina FC booking system: schema
-- All booking times are stored as Asia/Kolkata WALL-CLOCK time in `timestamp without time zone`
-- columns (start_ts / end_ts). That keeps "4 PM coaching" meaning 4 PM in Chennai, always.
-- =====================================================================================
create extension if not exists btree_gist;

-- ---------- courts: one row per bookable court (multiple courts per sport are supported) ----------
create table if not exists public.courts (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  sport       text not null check (sport in ('football', 'pickleball')),
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

-- ---------- court_settings: operating rules, one row per sport (shared by that sport's courts) ----------
create table if not exists public.court_settings (
  sport               text primary key check (sport in ('football', 'pickleball')),
  open_time           time not null default '06:00',
  close_time          time not null default '23:00',   -- the last booking must END by this time
  slot_minutes        int  not null default 60 check (slot_minutes in (30, 60, 90, 120)),
  min_slots           int  not null default 1 check (min_slots >= 1),
  max_slots           int  not null default 4 check (max_slots >= 1),
  advance_days        int  not null default 30 check (advance_days between 1 and 365),
  hold_minutes        int  not null default 10 check (hold_minutes between 3 and 60),
  cancel_cutoff_hours int  not null default 24 check (cancel_cutoff_hours >= 0),
  refund_percent      int  not null default 100 check (refund_percent between 0 and 100),
  coaching_enabled    boolean not null default false,
  coaching_start      time,
  coaching_end        time,
  terms               text not null default '',
  updated_at          timestamptz not null default now(),
  check (close_time > open_time),
  check (max_slots >= min_slots),
  check (not coaching_enabled or (coaching_start is not null and coaching_end is not null and coaching_end > coaching_start))
);

-- ---------- pricing_settings: base / weekend / special-day rates (₹ per hour) and promo codes ----------
create table if not exists public.pricing_settings (
  id           uuid primary key default gen_random_uuid(),
  sport        text not null check (sport in ('football', 'pickleball')),
  kind         text not null check (kind in ('base', 'weekend', 'special_day', 'promo')),
  amount       numeric(10,2) check (amount >= 0),            -- ₹ per hour (base / weekend / special_day)
  special_date date,                                          -- special_day
  promo_code   text,                                          -- promo
  percent_off  int check (percent_off between 1 and 100),     -- promo
  valid_from   date,
  valid_to     date,
  label        text,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (kind not in ('base', 'weekend', 'special_day') or amount is not null),
  check (kind <> 'special_day' or special_date is not null),
  check (kind <> 'promo' or (promo_code is not null and percent_off is not null))
);
create unique index if not exists pricing_one_base     on public.pricing_settings (sport) where kind = 'base';
create unique index if not exists pricing_one_weekend  on public.pricing_settings (sport) where kind = 'weekend';
create unique index if not exists pricing_one_special  on public.pricing_settings (sport, special_date) where kind = 'special_day';
create unique index if not exists pricing_one_promo    on public.pricing_settings (sport, upper(promo_code)) where kind = 'promo';

-- ---------- customers ----------
create table if not exists public.customers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text not null unique,      -- normalised 10-digit Indian mobile
  email      text,
  created_at timestamptz not null default now()
);

-- ---------- bookings ----------
create table if not exists public.bookings (
  id               uuid primary key default gen_random_uuid(),
  ref              text not null unique default ('MFC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  court_id         uuid not null references public.courts (id),
  customer_id      uuid not null references public.customers (id),
  sport            text not null check (sport in ('football', 'pickleball')),
  start_ts         timestamp not null,
  end_ts           timestamp not null,
  duration_minutes int generated always as ((extract(epoch from (end_ts - start_ts)) / 60)::int) stored,
  players          int not null check (players between 1 and 60),
  special_requests text,
  rate_per_hour    numeric(10,2) not null check (rate_per_hour >= 0),
  discount_amount  numeric(10,2) not null default 0 check (discount_amount >= 0),
  promo_code       text,
  amount           numeric(10,2) not null check (amount >= 0),
  status           text not null check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
  payment_status   text not null default 'unpaid'
                   check (payment_status in ('not_required', 'unpaid', 'paid', 'failed', 'refund_due', 'refunded')),
  hold_expires_at  timestamptz,
  paid_at          timestamptz,
  cancelled_at     timestamptz,
  cancel_reason    text,
  refund_amount    numeric(10,2) not null default 0,
  idempotency_key  text unique,
  created_by       text not null default 'customer' check (created_by in ('customer', 'admin')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (end_ts > start_ts),
  -- THE double-booking guarantee: no two ACTIVE bookings may overlap on the same court.
  -- Enforced by the database itself, so it holds for any client, any API and any race.
  constraint bookings_no_overlap exclude using gist (
    court_id with =,
    tsrange(start_ts, end_ts) with &&
  ) where (status in ('pending', 'confirmed'))
);
create index if not exists bookings_start_idx    on public.bookings (start_ts);
create index if not exists bookings_status_idx   on public.bookings (status, sport);
create index if not exists bookings_customer_idx on public.bookings (customer_id);
create index if not exists bookings_hold_idx     on public.bookings (hold_expires_at) where status = 'pending';

-- ---------- blocked_slots: maintenance / events / private matches / whole-day blocks ----------
create table if not exists public.blocked_slots (
  id         uuid primary key default gen_random_uuid(),
  sport      text check (sport in ('football', 'pickleball')),          -- null = every sport
  court_id   uuid references public.courts (id) on delete cascade,      -- null = every court of the sport
  start_ts   timestamp not null,
  end_ts     timestamp not null,
  kind       text not null default 'other' check (kind in ('maintenance', 'event', 'private_match', 'tournament', 'other')),
  reason     text,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (end_ts > start_ts)
);
create index if not exists blocked_range_idx on public.blocked_slots using gist (tsrange(start_ts, end_ts));

-- ---------- tournament_events: whole days that are closed to public booking ----------
create table if not exists public.tournament_events (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  sport      text check (sport in ('football', 'pickleball')),          -- null = every sport
  starts_on  date not null,
  ends_on    date not null,
  notes      text,
  is_active  boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists tournament_dates_idx on public.tournament_events (starts_on, ends_on);

-- ---------- payment_transactions ----------
create table if not exists public.payment_transactions (
  id                  uuid primary key default gen_random_uuid(),
  booking_id          uuid not null references public.bookings (id) on delete cascade,
  provider            text not null default 'razorpay',
  provider_order_id   text not null unique,
  provider_payment_id text unique,
  signature           text,
  amount_paise        bigint not null check (amount_paise >= 0),
  currency            text not null default 'INR',
  status              text not null default 'created' check (status in ('created', 'paid', 'failed', 'refunded')),
  method              text,
  error               text,
  raw                 jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists payments_booking_idx on public.payment_transactions (booking_id);

-- ---------- admin_users ----------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text,
  role       text not null default 'staff' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now()
);

-- ---------- rate_limits (used by the Edge Functions) ----------
create table if not exists public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (key, window_start)
);

-- ---------- audit_log ----------
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  actor      uuid,
  action     text not null,
  entity     text not null,
  entity_id  text,
  details    jsonb,
  created_at timestamptz not null default now()
);

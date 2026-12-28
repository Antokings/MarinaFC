-- Marina FC: ONE-STEP database setup (001 + 002 + 003 + 004 + 006 + 007 + 008 + 009 + 010 + 011 + 012 + 013 + 014 + 015 + 016 + 017 + 018 + 019 + 020 + 021 + 022 + 023 + 024 + 025 + 026 + 027 + 028 + 029 + 030 + 031 + 032 + 033 + 034 + 035 + 036; 005 is optional). Paste all of this into Supabase > SQL Editor and Run.

-- ================= 001_schema.sql =================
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


-- ================= 002_logic.sql =================
-- =====================================================================================
-- Marina FC booking system: business logic (rules live in the database, not in the browser)
-- =====================================================================================

create or replace function public.ist_now() returns timestamp
language sql stable as $$ select (now() at time zone 'Asia/Kolkata') $$;

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

drop trigger if exists trg_cs_updated on public.court_settings;
create trigger trg_cs_updated before update on public.court_settings for each row execute function public.set_updated_at();
drop trigger if exists trg_ps_updated on public.pricing_settings;
create trigger trg_ps_updated before update on public.pricing_settings for each row execute function public.set_updated_at();
drop trigger if exists trg_bk_updated on public.bookings;
create trigger trg_bk_updated before update on public.bookings for each row execute function public.set_updated_at();
drop trigger if exists trg_pt_updated on public.payment_transactions;
create trigger trg_pt_updated before update on public.payment_transactions for each row execute function public.set_updated_at();

-- ---------- roles ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid())
$$;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid() and role = 'owner')
$$;

create or replace function public._audit(p_action text, p_entity text, p_id text, p_details jsonb default null) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_log (actor, action, entity, entity_id, details) values (auth.uid(), p_action, p_entity, p_id, p_details)
$$;

-- ---------- helpers ----------
create or replace function public.norm_phone(p text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if length(d) = 12 and left(d, 2) = '91' then d := right(d, 10);
  elsif length(d) = 11 and left(d, 1) = '0' then d := right(d, 10);
  end if;
  if d !~ '^[6-9][0-9]{9}$' then return null; end if;
  return d;
end $$;

create or replace function public.release_expired_holds() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  update public.bookings set status = 'expired'
   where status = 'pending' and hold_expires_at is not null and hold_expires_at < now();
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- pricing ----------
create or replace function public._rate(p_sport text, p_date date) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select amount from public.pricing_settings where sport = p_sport and kind = 'special_day' and special_date = p_date and is_active),
    case when extract(dow from p_date) in (0, 6)
         then (select amount from public.pricing_settings where sport = p_sport and kind = 'weekend' and is_active) end,
    (select amount from public.pricing_settings where sport = p_sport and kind = 'base' and is_active),
    0)
$$;

create or replace function public.get_quote(p_sport text, p_date date, p_slots int, p_promo text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cfg public.court_settings; rate numeric; mins int; sub numeric; pct int := 0; plabel text; disc numeric := 0; promo_ok boolean := false;
begin
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then raise exception 'INVALID_SPORT'; end if;
  rate := public._rate(p_sport, p_date);
  mins := greatest(coalesce(p_slots, 1), 1) * cfg.slot_minutes;
  sub  := round(rate * mins / 60.0, 2);
  if p_promo is not null and length(trim(p_promo)) > 0 then
    select percent_off, label into pct, plabel from public.pricing_settings
     where sport = p_sport and kind = 'promo' and is_active and upper(promo_code) = upper(trim(p_promo))
       and (valid_from is null or p_date >= valid_from) and (valid_to is null or p_date <= valid_to);
    if found then promo_ok := true; disc := round(sub * pct / 100.0, 2); end if;
  end if;
  return jsonb_build_object('rate_per_hour', rate, 'minutes', mins, 'subtotal', sub, 'discount', disc, 'total', sub - disc,
    'requires_payment', (sub - disc) > 0, 'promo_applied', promo_ok, 'promo_label', plabel,
    'promo_error', case when p_promo is not null and length(trim(p_promo)) > 0 and not promo_ok then 'INVALID_PROMO' end);
end $$;

-- =====================================================================================
-- THE GUARD: every booking that is (or becomes) active is validated here, for every writer.
-- Customer API, admin tools and even direct SQL all pass through these rules.
-- =====================================================================================
create or replace function public.bookings_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.court_settings; c public.courts; d date; s_off interval; e_off interval; mins int; kslots int; blk text;
begin
  if new.status not in ('pending', 'confirmed') then return new; end if;
  if tg_op = 'UPDATE' and old.status in ('pending', 'confirmed')
     and old.start_ts = new.start_ts and old.end_ts = new.end_ts and old.court_id = new.court_id then
    return new;
  end if;

  select * into c from public.courts where id = new.court_id;
  if not found or not c.is_active then raise exception 'COURT_UNAVAILABLE'; end if;
  if c.sport <> new.sport then raise exception 'COURT_SPORT_MISMATCH'; end if;
  select * into cfg from public.court_settings where sport = new.sport;
  if not found then raise exception 'INVALID_SPORT'; end if;

  d := new.start_ts::date;
  if new.end_ts <= new.start_ts or new.end_ts > (d + 1)::timestamp then raise exception 'INVALID_RANGE'; end if;
  s_off := new.start_ts - d::timestamp;
  e_off := new.end_ts - d::timestamp;

  -- operating hours
  if s_off < (cfg.open_time - time '00:00') or e_off > (cfg.close_time - time '00:00') then raise exception 'OUTSIDE_HOURS'; end if;

  -- slot grid + duration limits
  mins := (extract(epoch from (new.end_ts - new.start_ts)) / 60)::int;
  if mins % cfg.slot_minutes <> 0
     or ((extract(epoch from (s_off - (cfg.open_time - time '00:00'))) / 60)::int % cfg.slot_minutes) <> 0 then
    raise exception 'INVALID_DURATION';
  end if;
  kslots := mins / cfg.slot_minutes;
  if kslots < cfg.min_slots or kslots > cfg.max_slots then raise exception 'INVALID_DURATION'; end if;

  -- past dates / advance limit (when the booking is created, moved, or revived)
  if tg_op = 'INSERT' or old.status not in ('pending', 'confirmed') or old.start_ts <> new.start_ts then
    if new.start_ts <= public.ist_now() then raise exception 'PAST_SLOT'; end if;
    if d > public.ist_now()::date + cfg.advance_days then raise exception 'TOO_FAR_AHEAD'; end if;
  end if;

  -- daily coaching window (protected)
  if cfg.coaching_enabled and tsrange(new.start_ts, new.end_ts) && tsrange(d + cfg.coaching_start, d + cfg.coaching_end) then
    raise exception 'COACHING_HOURS';
  end if;

  -- tournament days
  if exists (select 1 from public.tournament_events e
              where e.is_active and (e.sport is null or e.sport = new.sport) and d between e.starts_on and e.ends_on) then
    raise exception 'TOURNAMENT_DAY';
  end if;

  -- admin blocks (maintenance, events, private matches...)
  select b.kind into blk from public.blocked_slots b
   where (b.sport is null or b.sport = new.sport) and (b.court_id is null or b.court_id = new.court_id)
     and tsrange(b.start_ts, b.end_ts) && tsrange(new.start_ts, new.end_ts) limit 1;
  if found then raise exception 'SLOT_BLOCKED:%', blk; end if;

  return new;
end $$;

drop trigger if exists trg_bookings_guard on public.bookings;
create trigger trg_bookings_guard before insert or update on public.bookings for each row execute function public.bookings_guard();

-- Blocks / tournaments can't be created on top of existing bookings: cancel or reschedule those first.
create or replace function public.blocked_slots_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare refs text;
begin
  select string_agg(b.ref, ', ') into refs from public.bookings b
   where b.status in ('pending', 'confirmed') and (new.sport is null or b.sport = new.sport)
     and (new.court_id is null or b.court_id = new.court_id)
     and tsrange(b.start_ts, b.end_ts) && tsrange(new.start_ts, new.end_ts);
  if refs is not null then raise exception 'BLOCK_CONFLICT: existing bookings %', refs; end if;
  return new;
end $$;
drop trigger if exists trg_blocked_guard on public.blocked_slots;
create trigger trg_blocked_guard before insert or update on public.blocked_slots for each row execute function public.blocked_slots_guard();

create or replace function public.tournament_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare refs text;
begin
  if not new.is_active then return new; end if;
  select string_agg(b.ref, ', ') into refs from public.bookings b
   where b.status in ('pending', 'confirmed') and (new.sport is null or b.sport = new.sport)
     and b.start_ts::date between new.starts_on and new.ends_on;
  if refs is not null then raise exception 'BLOCK_CONFLICT: existing bookings %', refs; end if;
  return new;
end $$;
drop trigger if exists trg_tournament_guard on public.tournament_events;
create trigger trg_tournament_guard before insert or update on public.tournament_events for each row execute function public.tournament_guard();

-- Operating hours and the coaching window can only be changed by an owner (or from the SQL console),
-- and never on top of existing bookings.
create or replace function public.court_settings_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare refs text; privileged boolean := (current_user in ('postgres', 'supabase_admin') and auth.uid() is null) or public.is_owner();
begin
  if (old.coaching_enabled, old.coaching_start, old.coaching_end) is distinct from (new.coaching_enabled, new.coaching_start, new.coaching_end)
     and not privileged then
    raise exception 'COACHING_PROTECTED: only an owner can change the coaching window';
  end if;
  select string_agg(b.ref, ', ') into refs from public.bookings b
   where b.sport = new.sport and b.status in ('pending', 'confirmed') and b.start_ts > public.ist_now()
     and (
       (new.coaching_enabled and tsrange(b.start_ts, b.end_ts) && tsrange(b.start_ts::date + new.coaching_start, b.start_ts::date + new.coaching_end))
       or (b.start_ts - b.start_ts::date::timestamp) < (new.open_time - time '00:00')
       or (b.end_ts - b.start_ts::date::timestamp) > (new.close_time - time '00:00')
       or (extract(epoch from (b.end_ts - b.start_ts)) / 60)::int % new.slot_minutes <> 0
     );
  if refs is not null then raise exception 'SETTINGS_CONFLICT: existing bookings %', refs; end if;
  return new;
end $$;
drop trigger if exists trg_cs_guard on public.court_settings;
create trigger trg_cs_guard before update on public.court_settings for each row execute function public.court_settings_guard();

-- =====================================================================================
-- AVAILABILITY (read-only, safe for the public)
-- =====================================================================================
create or replace function public._day_slots(p_sport text, p_date date)
returns table (slot_start time, slot_end time, state text, label text, free_courts int, price numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare cfg public.court_settings; tourney boolean; rate numeric; now_ist timestamp := public.ist_now();
begin
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then return; end if;
  rate := public._rate(p_sport, p_date);
  tourney := exists (select 1 from public.tournament_events e
                      where e.is_active and (e.sport is null or e.sport = p_sport) and p_date between e.starts_on and e.ends_on);
  return query
  with grid as (
    select (p_date + cfg.open_time + (g * cfg.slot_minutes) * interval '1 minute') as s_ts,
           (p_date + cfg.open_time + ((g + 1) * cfg.slot_minutes) * interval '1 minute') as e_ts
      from generate_series(0, 300) g
     where (p_date + cfg.open_time + ((g + 1) * cfg.slot_minutes) * interval '1 minute') <= (p_date + cfg.close_time)
  ), cs as (
    select id from public.courts where sport = p_sport and is_active
  ), per as (
    select gr.s_ts, gr.e_ts, cs.id as court_id,
      exists (select 1 from public.blocked_slots b where (b.sport is null or b.sport = p_sport) and (b.court_id is null or b.court_id = cs.id)
               and tsrange(b.start_ts, b.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as blk,
      exists (select 1 from public.bookings k where k.court_id = cs.id and k.status = 'confirmed'
               and tsrange(k.start_ts, k.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as conf,
      exists (select 1 from public.bookings k where k.court_id = cs.id and k.status = 'pending'
               and tsrange(k.start_ts, k.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as pend
      from grid gr cross join cs
  ), agg as (
    select s_ts, e_ts,
           count(*) filter (where not blk and not conf and not pend)::int as nfree,
           count(*) filter (where blk)::int as nblk,
           count(*) filter (where conf and not blk)::int as nconf,
           count(*) filter (where pend and not blk and not conf)::int as npend
      from per group by s_ts, e_ts
  )
  select a.s_ts::time, a.e_ts::time,
    case
      when a.s_ts <= now_ist then 'past'
      when cfg.coaching_enabled and tsrange(a.s_ts, a.e_ts) && tsrange(p_date + cfg.coaching_start, p_date + cfg.coaching_end) then 'coaching'
      when tourney then 'blocked'
      when a.nfree > 0 then 'available'
      when a.nblk > 0 and a.nconf = 0 and a.npend = 0 then 'blocked'
      when a.nconf > 0 then 'booked'
      when a.npend > 0 then 'pending'
      else 'blocked' end,
    case
      when a.s_ts <= now_ist then 'Past'
      when cfg.coaching_enabled and tsrange(a.s_ts, a.e_ts) && tsrange(p_date + cfg.coaching_start, p_date + cfg.coaching_end)
        then initcap(p_sport) || ' Coaching – Unavailable'
      when tourney then 'Unavailable – Tournament Day'
      when a.nfree > 0 then 'Available'
      when a.nblk > 0 and a.nconf = 0 and a.npend = 0 then 'Unavailable – ' || coalesce((
          select case b.kind when 'tournament' then 'Tournament' when 'maintenance' then 'Maintenance' when 'event' then 'Special Event'
                              when 'private_match' then 'Private Match' else 'Blocked' end
            from public.blocked_slots b where (b.sport is null or b.sport = p_sport) and tsrange(b.start_ts, b.end_ts) && tsrange(a.s_ts, a.e_ts) limit 1), 'Blocked')
      when a.nconf > 0 then 'Booked'
      when a.npend > 0 then 'Pending confirmation'
      else 'Unavailable' end,
    a.nfree, round(rate * cfg.slot_minutes / 60.0, 2)
  from agg a order by a.s_ts;
end $$;

create or replace function public.get_day_slots(p_sport text, p_date date)
returns table (slot_start time, slot_end time, state text, label text, free_courts int, price numeric)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_sport not in ('football', 'pickleball') or p_date is null then raise exception 'INVALID_INPUT'; end if;
  perform public.release_expired_holds();
  return query select * from public._day_slots(p_sport, p_date);
end $$;

create or replace function public.get_month_status(p_sport text, p_year int, p_month int)
returns table (day date, status text, label text, available_slots int)
language plpgsql security definer set search_path = public, pg_temp as $$
declare cfg public.court_settings; d date; first_day date; last_day date; today date := public.ist_now()::date;
        n_av int; n_bk int; n_bl int; n_co int; n_pa int; n_all int; tourney text;
begin
  if p_sport not in ('football', 'pickleball') or p_month not between 1 and 12 or p_year not between 2000 and 2100 then raise exception 'INVALID_INPUT'; end if;
  perform public.release_expired_holds();
  select * into cfg from public.court_settings where sport = p_sport;
  first_day := make_date(p_year, p_month, 1);
  last_day := (first_day + interval '1 month - 1 day')::date;
  for d in select g::date from generate_series(first_day, last_day, interval '1 day') g loop
    day := d; available_slots := 0; label := null;
    if d < today then status := 'past'; label := 'Past'; return next; continue; end if;
    if d > today + cfg.advance_days then status := 'beyond'; label := 'Too far ahead'; return next; continue; end if;
    select title into tourney from public.tournament_events e
     where e.is_active and (e.sport is null or e.sport = p_sport) and d between e.starts_on and e.ends_on limit 1;
    if found then status := 'tournament'; label := 'Unavailable – Tournament Day'; return next; continue; end if;
    select count(*) filter (where s.state = 'available'), count(*) filter (where s.state = 'booked'),
           count(*) filter (where s.state = 'blocked'), count(*) filter (where s.state = 'coaching'),
           count(*) filter (where s.state = 'pending'), count(*)
      into n_av, n_bk, n_bl, n_co, n_pa, n_all from public._day_slots(p_sport, d) s;
    available_slots := n_av;
    if n_av > 0 then status := 'available'; label := n_av || ' slots free';
    elsif n_bk + n_pa > 0 then status := 'full'; label := 'Fully booked';
    elsif n_bl > 0 then status := 'blocked'; label := 'Unavailable';
    else status := 'closed'; label := 'No slots left today'; end if;
    return next;
  end loop;
end $$;

create or replace function public.get_public_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(cs.sport, jsonb_build_object(
    'open_time', to_char(cs.open_time, 'HH24:MI'), 'close_time', to_char(cs.close_time, 'HH24:MI'),
    'slot_minutes', cs.slot_minutes, 'min_slots', cs.min_slots, 'max_slots', cs.max_slots,
    'advance_days', cs.advance_days, 'hold_minutes', cs.hold_minutes,
    'cancel_cutoff_hours', cs.cancel_cutoff_hours, 'refund_percent', cs.refund_percent,
    'coaching', case when cs.coaching_enabled then jsonb_build_object('start', to_char(cs.coaching_start, 'HH24:MI'), 'end', to_char(cs.coaching_end, 'HH24:MI')) end,
    'terms', cs.terms,
    'court_name', (select c.name from public.courts c where c.sport = cs.sport and c.is_active order by c.sort_order limit 1),
    'courts', (select count(*) from public.courts c where c.sport = cs.sport and c.is_active),
    'base_rate', coalesce((select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'base' and p.is_active), 0),
    'weekend_rate', (select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'weekend' and p.is_active)
  )), '{}'::jsonb) from public.court_settings cs
$$;

-- =====================================================================================
-- BOOKING WRITES (called by the Edge Functions with the service role, or by admins)
-- =====================================================================================
create or replace function public._create_booking(
  p_sport text, p_date date, p_start time, p_slots int,
  p_name text, p_phone text, p_email text, p_players int, p_requests text,
  p_promo text, p_idem text, p_by text, p_confirm boolean, p_mark_paid boolean
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.court_settings; q jsonb; v_phone text; cid uuid; c record; b public.bookings; placed boolean := false;
  last_err text := 'NO_COURT'; st timestamp; en timestamp; total numeric; existing public.bookings; is_free boolean;
begin
  perform public.release_expired_holds();
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then raise exception 'INVALID_SPORT'; end if;

  -- duplicate submissions return the original booking instead of creating another
  if p_idem is not null then
    select * into existing from public.bookings where idempotency_key = p_idem;
    if found then return public._booking_json(existing.id); end if;
  end if;

  if p_name is null or length(trim(p_name)) < 2 or length(p_name) > 80 then raise exception 'INVALID_NAME'; end if;
  v_phone := public.norm_phone(p_phone);
  if v_phone is null then raise exception 'INVALID_PHONE'; end if;
  if p_email is not null and length(trim(p_email)) > 0 and p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL'; end if;
  if p_players is null or p_players < 1 or p_players > 60 then raise exception 'INVALID_PLAYERS'; end if;
  if p_slots is null or p_slots < 1 then raise exception 'INVALID_DURATION'; end if;
  if p_requests is not null and length(p_requests) > 500 then raise exception 'INVALID_INPUT'; end if;

  st := p_date + p_start;
  en := st + (p_slots * cfg.slot_minutes) * interval '1 minute';
  q := public.get_quote(p_sport, p_date, p_slots, p_promo);
  total := (q->>'total')::numeric;
  is_free := total = 0;

  insert into public.customers (name, phone, email) values (trim(p_name), v_phone, nullif(trim(coalesce(p_email, '')), ''))
  on conflict (phone) do update set name = excluded.name, email = coalesce(excluded.email, public.customers.email)
  returning id into cid;

  for c in select id from public.courts where sport = p_sport and is_active order by sort_order, created_at loop
    begin
      insert into public.bookings (court_id, customer_id, sport, start_ts, end_ts, players, special_requests,
        rate_per_hour, discount_amount, promo_code, amount, status, payment_status, hold_expires_at, paid_at, idempotency_key, created_by)
      values (c.id, cid, p_sport, st, en, p_players, nullif(trim(coalesce(p_requests, '')), ''),
        (q->>'rate_per_hour')::numeric, (q->>'discount')::numeric,
        case when (q->>'promo_applied')::boolean then upper(trim(p_promo)) end, total,
        case when is_free or p_confirm then 'confirmed' else 'pending' end,
        case when is_free then 'not_required' when p_mark_paid then 'paid' else 'unpaid' end,
        case when is_free or p_confirm then null else now() + cfg.hold_minutes * interval '1 minute' end,
        case when p_mark_paid and not is_free then now() end, p_idem, p_by)
      returning * into b;
      placed := true; exit;
    exception
      when exclusion_violation then last_err := 'SLOT_TAKEN';
      when others then
        if sqlerrm like 'SLOT_BLOCKED%' then last_err := sqlerrm; else raise; end if;
    end;
  end loop;
  if not placed then raise exception '%', last_err; end if;
  return public._booking_json(b.id);
end $$;

create or replace function public._booking_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', b.id, 'ref', b.ref, 'sport', b.sport, 'court', c.name, 'status', b.status, 'payment_status', b.payment_status,
    'date', b.start_ts::date, 'start_time', to_char(b.start_ts, 'HH24:MI'), 'end_time', to_char(b.end_ts, 'HH24:MI'),
    'duration_minutes', b.duration_minutes, 'players', b.players, 'special_requests', b.special_requests,
    'rate_per_hour', b.rate_per_hour, 'discount', b.discount_amount, 'promo_code', b.promo_code, 'amount', b.amount,
    'customer_name', cu.name, 'customer_phone', cu.phone, 'customer_email', cu.email,
    'hold_expires_at', b.hold_expires_at, 'seconds_left', case when b.status = 'pending' and b.hold_expires_at is not null
        then greatest(0, extract(epoch from (b.hold_expires_at - now()))::int) end,
    'created_at', b.created_at, 'paid_at', b.paid_at)
  from public.bookings b join public.courts c on c.id = b.court_id join public.customers cu on cu.id = b.customer_id
  where b.id = p_id
$$;

create or replace function public.create_booking_hold(
  p_sport text, p_date date, p_start time, p_slots int, p_name text, p_phone text, p_email text,
  p_players int, p_requests text, p_promo text, p_idem text
) returns jsonb language sql security definer set search_path = public, pg_temp as $$
  select public._create_booking(p_sport, p_date, p_start, p_slots, p_name, p_phone, p_email, p_players, p_requests, p_promo, p_idem, 'customer', false, false)
$$;

create or replace function public.release_hold(p_booking_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Payment could not be started'
   where id = p_booking_id and status = 'pending' and payment_status = 'unpaid'
$$;

create or replace function public.attach_payment_order(p_booking_id uuid, p_order_id text, p_amount_paise bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  perform public.release_expired_holds();
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
  if p_amount_paise <> round(b.amount * 100) then raise exception 'AMOUNT_MISMATCH'; end if;
  insert into public.payment_transactions (booking_id, provider_order_id, amount_paise) values (p_booking_id, p_order_id, p_amount_paise);
  update public.bookings set payment_status = 'unpaid' where id = p_booking_id;
end $$;

-- Called ONLY after the Edge Function has verified Razorpay's signature AND fetched the payment from Razorpay.
create or replace function public.confirm_booking_payment(
  p_order_id text, p_payment_id text, p_signature text, p_amount_paise bigint, p_method text, p_raw jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.payment_transactions; b public.bookings;
begin
  select * into t from public.payment_transactions where provider_order_id = p_order_id for update;
  if not found then raise exception 'UNKNOWN_ORDER'; end if;
  if t.amount_paise <> p_amount_paise then raise exception 'AMOUNT_MISMATCH'; end if;
  select * into b from public.bookings where id = t.booking_id for update;

  if t.status = 'paid' then return public._booking_json(b.id); end if;   -- idempotent (webhook + browser both arrive)
  update public.payment_transactions set status = 'paid', provider_payment_id = p_payment_id, signature = p_signature, method = p_method, raw = p_raw, error = null where id = t.id;

  if b.status = 'confirmed' then
    update public.bookings set payment_status = 'paid', paid_at = coalesce(paid_at, now()) where id = b.id;
  elsif b.status in ('pending', 'expired') then
    -- a late payment (hold expired) revives the booking only if the slot is still free
    begin
      update public.bookings set status = 'confirmed', payment_status = 'paid', paid_at = now(), hold_expires_at = null where id = b.id;
    exception when others then
      update public.bookings set payment_status = 'refund_due', paid_at = now() where id = b.id;
    end;
  else
    update public.bookings set payment_status = 'refund_due', paid_at = now() where id = b.id;
  end if;
  return public._booking_json(b.id);
end $$;

create or replace function public.fail_booking_payment(p_order_id text, p_error text, p_raw jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.payment_transactions;
begin
  select * into t from public.payment_transactions where provider_order_id = p_order_id for update;
  if not found or t.status = 'paid' then return; end if;
  update public.payment_transactions set status = 'failed', error = left(p_error, 300), raw = p_raw where id = t.id;
  update public.bookings set payment_status = 'failed' where id = t.booking_id and status = 'pending';
end $$;

-- Customer-facing lookup: needs BOTH the booking reference and the phone number.
create or replace function public.lookup_booking(p_ref text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; v_phone text := public.norm_phone(p_phone); j jsonb;
begin
  perform public.release_expired_holds();
  select bk.* into b from public.bookings bk join public.customers cu on cu.id = bk.customer_id
   where bk.ref = upper(trim(p_ref)) and cu.phone = v_phone;
  if not found then return null; end if;
  j := public._booking_json(b.id);
  return j - 'customer_email';
end $$;

-- ---------- rate limiting for the public Edge Functions ----------
create or replace function public.check_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); n int;
begin
  insert into public.rate_limits (key, window_start, hits) values (p_key, w, 1)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1 returning hits into n;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '1 day'; end if;
  return n <= p_max;
end $$;

-- =====================================================================================
-- ADMIN OPERATIONS (callable by signed-in admins only)
-- =====================================================================================
create or replace function public.admin_create_booking(
  p_sport text, p_date date, p_start time, p_slots int, p_name text, p_phone text, p_email text,
  p_players int, p_requests text, p_mark_paid boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  j := public._create_booking(p_sport, p_date, p_start, p_slots, p_name, p_phone, p_email, p_players, p_requests, null, null, 'admin', true, p_mark_paid);
  perform public._audit('booking.create', 'booking', j->>'ref', j);
  return j;
end $$;

create or replace function public.admin_confirm_booking(p_id uuid, p_mark_paid boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  perform public.release_expired_holds();
  select * into b from public.bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status not in ('pending', 'expired') then raise exception 'INVALID_STATE'; end if;
  update public.bookings set status = 'confirmed', hold_expires_at = null,
         payment_status = case when amount = 0 then 'not_required' when p_mark_paid then 'paid' else payment_status end,
         paid_at = case when p_mark_paid and amount > 0 then now() else paid_at end
   where id = p_id;
  perform public._audit('booking.confirm', 'booking', b.ref, jsonb_build_object('mark_paid', p_mark_paid));
  return public._booking_json(p_id);
end $$;

create or replace function public.admin_cancel_booking(p_id uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; cfg public.court_settings; refund numeric := 0;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into b from public.bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status in ('cancelled', 'expired') then return public._booking_json(p_id); end if;
  select * into cfg from public.court_settings where sport = b.sport;
  if b.payment_status = 'paid' and b.start_ts - public.ist_now() >= cfg.cancel_cutoff_hours * interval '1 hour' then
    refund := round(b.amount * cfg.refund_percent / 100.0, 2);
  end if;
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = left(p_reason, 300), refund_amount = refund,
         payment_status = case when b.payment_status = 'paid' and refund > 0 then 'refund_due' else b.payment_status end
   where id = p_id;
  perform public._audit('booking.cancel', 'booking', b.ref, jsonb_build_object('reason', p_reason, 'refund_due', refund));
  return public._booking_json(p_id);
end $$;

create or replace function public.admin_mark_refunded(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.bookings set payment_status = 'refunded' where id = p_id and payment_status in ('refund_due', 'paid');
  perform public._audit('booking.refunded', 'booking', p_id::text, null);
  return public._booking_json(p_id);
end $$;

create or replace function public.admin_reschedule_booking(p_id uuid, p_date date, p_start time) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; ns timestamp; ne timestamp;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  perform public.release_expired_holds();
  select * into b from public.bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status not in ('pending', 'confirmed') then raise exception 'INVALID_STATE'; end if;
  ns := p_date + p_start; ne := ns + (b.end_ts - b.start_ts);
  begin
    update public.bookings set start_ts = ns, end_ts = ne where id = p_id;
  exception when exclusion_violation then raise exception 'SLOT_TAKEN';
  end;
  perform public._audit('booking.reschedule', 'booking', b.ref, jsonb_build_object('from', b.start_ts, 'to', ns));
  return public._booking_json(p_id);
end $$;

create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare today date := public.ist_now()::date; mstart date := date_trunc('month', public.ist_now())::date;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return jsonb_build_object(
    'bookings_today',    (select count(*) from public.bookings where start_ts::date = today and status in ('pending', 'confirmed')),
    'upcoming',          (select count(*) from public.bookings where start_ts > public.ist_now() and status = 'confirmed'),
    'football_total',    (select count(*) from public.bookings where sport = 'football' and status = 'confirmed'),
    'pickleball_total',  (select count(*) from public.bookings where sport = 'pickleball' and status = 'confirmed'),
    'revenue_today',     coalesce((select sum(amount) from public.bookings where payment_status = 'paid' and (paid_at at time zone 'Asia/Kolkata')::date = today), 0),
    'revenue_month',     coalesce((select sum(amount) from public.bookings where payment_status = 'paid' and (paid_at at time zone 'Asia/Kolkata')::date >= mstart), 0),
    'pending_payments',  (select count(*) from public.bookings where status = 'pending' and payment_status in ('unpaid', 'failed')),
    'pending_amount',    coalesce((select sum(amount) from public.bookings where status = 'pending' and payment_status in ('unpaid', 'failed')), 0),
    'refunds_due',       (select count(*) from public.bookings where payment_status = 'refund_due'),
    'cancelled',         (select count(*) from public.bookings where status = 'cancelled'));
end $$;


-- ================= 003_security.sql =================
-- =====================================================================================
-- Marina FC booking system: Row Level Security + function permissions
-- Customers never touch tables. They call a few read-only functions and the Edge Functions.
-- =====================================================================================
alter table public.courts               enable row level security;
alter table public.court_settings       enable row level security;
alter table public.pricing_settings     enable row level security;
alter table public.customers            enable row level security;
alter table public.bookings             enable row level security;
alter table public.blocked_slots        enable row level security;
alter table public.tournament_events    enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.admin_users          enable row level security;
alter table public.rate_limits          enable row level security;
alter table public.audit_log            enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;   -- narrowed by the policies below
grant usage on schema public to anon, authenticated;

-- admins (staff + owners): read operational data
create policy admin_read_bookings  on public.bookings            for select to authenticated using (public.is_admin());
create policy admin_read_customers on public.customers           for select to authenticated using (public.is_admin());
create policy admin_read_payments  on public.payment_transactions for select to authenticated using (public.is_admin());
create policy admin_read_audit     on public.audit_log           for select to authenticated using (public.is_admin());
create policy admin_read_courts    on public.courts              for select to authenticated using (public.is_admin());
create policy admin_read_settings  on public.court_settings      for select to authenticated using (public.is_admin());
create policy admin_read_pricing   on public.pricing_settings    for select to authenticated using (public.is_admin());
create policy admin_read_admins    on public.admin_users         for select to authenticated using (public.is_admin());

-- admins: manage availability (blocks, tournaments)
create policy admin_blocks_all on public.blocked_slots     for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_tourn_all  on public.tournament_events for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- owners only: pricing, courts, operating rules (incl. the protected coaching window), admin users
create policy owner_pricing_w   on public.pricing_settings for all    to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_courts_w    on public.courts           for all    to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_settings_u  on public.court_settings   for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_admins_w    on public.admin_users      for all    to authenticated using (public.is_owner()) with check (public.is_owner());

-- No bookings/customers/payments writes from the client at all: only through the functions below.
revoke insert, update, delete on public.bookings, public.customers, public.payment_transactions, public.audit_log, public.rate_limits from authenticated;
revoke insert, delete on public.court_settings from authenticated;

-- ---------- function permissions: deny by default, then grant exactly what each role needs ----------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and p.proname !~ '^(gbt_|gist_)' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- public (read-only)
grant execute on function public.get_day_slots(text, date)               to anon, authenticated;
grant execute on function public.get_month_status(text, int, int)        to anon, authenticated;
grant execute on function public.get_quote(text, date, int, text)       to anon, authenticated, service_role;
grant execute on function public.get_public_config()                    to anon, authenticated;
grant execute on function public.lookup_booking(text, text)             to anon, authenticated;
-- row-level-security helpers
grant execute on function public.is_admin(), public.is_owner(), public.ist_now() to authenticated;
-- admin tools (each one re-checks is_admin() internally)
grant execute on function public.admin_create_booking(text, date, time, int, text, text, text, int, text, boolean) to authenticated;
grant execute on function public.admin_confirm_booking(uuid, boolean)    to authenticated;
grant execute on function public.admin_cancel_booking(uuid, text)        to authenticated;
grant execute on function public.admin_mark_refunded(uuid)               to authenticated;
grant execute on function public.admin_reschedule_booking(uuid, date, time) to authenticated;
grant execute on function public.admin_stats()                           to authenticated;
-- server only (Edge Functions use the service role)
grant execute on function public.create_booking_hold(text, date, time, int, text, text, text, int, text, text, text) to service_role;
grant execute on function public.release_hold(uuid)                      to service_role;
grant execute on function public.attach_payment_order(uuid, text, bigint) to service_role;
grant execute on function public.confirm_booking_payment(text, text, text, bigint, text, jsonb) to service_role;
grant execute on function public.fail_booking_payment(text, text, jsonb) to service_role;
grant execute on function public.check_rate_limit(text, int, int)        to service_role;
grant execute on function public.release_expired_holds()                 to service_role;
grant all on all tables in schema public to service_role;


-- ================= 004_seed.sql =================
-- =====================================================================================
-- Starting configuration (NOT fake data: no bookings or customers are created).
-- Everything below can be changed from the admin dashboard afterwards.
-- =====================================================================================
insert into public.courts (slug, name, sport, sort_order) values
  ('football-turf', 'Football Turf', 'football', 1),
  ('pickleball-court-1', 'Pickleball Court', 'pickleball', 1)
on conflict (slug) do nothing;

-- Operating hours are PLACEHOLDERS (06:00–23:00): confirm them in Admin > Settings before going live.
insert into public.court_settings (sport, open_time, close_time, slot_minutes, min_slots, max_slots, advance_days, hold_minutes,
                                   cancel_cutoff_hours, refund_percent, coaching_enabled, coaching_start, coaching_end, terms) values
  ('football', '06:00', '23:00', 60, 1, 4, 30, 10, 24, 100, true, '16:00', '18:00',
   E'1. A booking is confirmed only after successful payment.\n2. Cancellations made at least 24 hours before the start time are eligible for a full refund; later cancellations are not refundable.\n3. Football coaching runs daily from 4:00 PM to 6:00 PM and the turf cannot be booked then.\n4. Please arrive 10 minutes early. Time lost by late arrival is not extended.\n5. Marina FC may cancel for weather, maintenance or tournaments, with a full refund.'),
  ('pickleball', '06:00', '23:00', 60, 1, 2, 30, 10, 2, 0, false, null, null,
   E'1. Pickleball reservations are currently free.\n2. Please cancel at least 2 hours ahead if you cannot attend, so others can play.\n3. Repeated no-shows may lead to booking restrictions.')
on conflict (sport) do nothing;

insert into public.pricing_settings (sport, kind, amount, label) values
  ('football', 'base', 2400, 'Football turf per hour'),
  ('pickleball', 'base', 0, 'Pickleball (free for now)')
on conflict do nothing;


-- ================= 006_customer_accounts.sql =================
-- =====================================================================================
-- Phase 1 update: customer accounts, cricket, 24-hour opening, weekday coaching windows.
-- Payment is NOT taken online in this phase: customer bookings are confirmed straight away and
-- marked "pay at venue" (payment_status = 'unpaid'). Razorpay stays installed for a later phase.
-- Safe to run once after 001–005.
-- =====================================================================================

-- ---------- game: what is being played on the court (the turf serves football AND cricket) ----------
alter table public.bookings add column if not exists game text;
update public.bookings set game = sport where game is null;
alter table public.bookings alter column game set not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_game_check') then
    alter table public.bookings add constraint bookings_game_check check (
      (sport = 'football' and game in ('football', 'cricket')) or (sport = 'pickleball' and game = 'pickleball'));
  end if;
end $$;

-- older writers (admin manual bookings, the payment functions) don't pass a game: default it to the sport
create or replace function public.bookings_default_game() returns trigger
language plpgsql as $$ begin new.game := coalesce(new.game, new.sport); return new; end $$;
drop trigger if exists trg_bookings_game on public.bookings;
create trigger trg_bookings_game before insert on public.bookings for each row execute function public.bookings_default_game();

-- ---------- customers can now have a login ----------
alter table public.customers add column if not exists user_id uuid unique references auth.users (id) on delete set null;

-- ---------- coaching windows per weekday (0 = Sunday ... 6 = Saturday) ----------
create table if not exists public.coaching_windows (
  id         uuid primary key default gen_random_uuid(),
  sport      text not null check (sport in ('football', 'pickleball')),
  weekday    smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time   time not null,
  label      text not null default 'Coaching',
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists coaching_windows_idx on public.coaching_windows (sport, weekday);

-- true when [s, e) overlaps a coaching window of that sport (new weekday table, or the legacy daily window)
create or replace function public._in_coaching(p_sport text, s timestamp, e timestamp) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.coaching_windows w
     where w.sport = p_sport and w.weekday = extract(dow from s::date)
       and tsrange(s, e) && tsrange(s::date + w.start_time, s::date + w.end_time))
  or exists (
    select 1 from public.court_settings c
     where c.sport = p_sport and c.coaching_enabled
       and tsrange(s, e) && tsrange(s::date + c.coaching_start, s::date + c.coaching_end))
$$;

-- A coaching window can't be added on top of existing future bookings.
create or replace function public.coaching_windows_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare refs text;
begin
  select string_agg(b.ref, ', ') into refs from public.bookings b
   where b.sport = new.sport and b.status in ('pending', 'confirmed') and b.start_ts > public.ist_now()
     and extract(dow from b.start_ts::date) = new.weekday
     and tsrange(b.start_ts, b.end_ts) && tsrange(b.start_ts::date + new.start_time, b.start_ts::date + new.end_time);
  if refs is not null then raise exception 'SETTINGS_CONFLICT: existing bookings %', refs; end if;
  return new;
end $$;
drop trigger if exists trg_coaching_guard on public.coaching_windows;
create trigger trg_coaching_guard before insert or update on public.coaching_windows for each row execute function public.coaching_windows_guard();

-- ---------- the booking guard, now using _in_coaching ----------
create or replace function public.bookings_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.court_settings; c public.courts; d date; s_off interval; e_off interval; mins int; kslots int; blk text;
begin
  if new.status not in ('pending', 'confirmed') then return new; end if;
  if tg_op = 'UPDATE' and old.status in ('pending', 'confirmed')
     and old.start_ts = new.start_ts and old.end_ts = new.end_ts and old.court_id = new.court_id then
    return new;
  end if;

  select * into c from public.courts where id = new.court_id;
  if not found or not c.is_active then raise exception 'COURT_UNAVAILABLE'; end if;
  if c.sport <> new.sport then raise exception 'COURT_SPORT_MISMATCH'; end if;
  select * into cfg from public.court_settings where sport = new.sport;
  if not found then raise exception 'INVALID_SPORT'; end if;

  d := new.start_ts::date;
  if new.end_ts <= new.start_ts or new.end_ts > (d + 1)::timestamp then raise exception 'INVALID_RANGE'; end if;
  s_off := new.start_ts - d::timestamp;
  e_off := new.end_ts - d::timestamp;

  if s_off < (cfg.open_time - time '00:00') or e_off > (cfg.close_time - time '00:00') then raise exception 'OUTSIDE_HOURS'; end if;

  mins := (extract(epoch from (new.end_ts - new.start_ts)) / 60)::int;
  if mins % cfg.slot_minutes <> 0
     or ((extract(epoch from (s_off - (cfg.open_time - time '00:00'))) / 60)::int % cfg.slot_minutes) <> 0 then
    raise exception 'INVALID_DURATION';
  end if;
  kslots := mins / cfg.slot_minutes;
  if kslots < cfg.min_slots or kslots > cfg.max_slots then raise exception 'INVALID_DURATION'; end if;

  if tg_op = 'INSERT' or old.status not in ('pending', 'confirmed') or old.start_ts <> new.start_ts then
    if new.start_ts <= public.ist_now() then raise exception 'PAST_SLOT'; end if;
    if d > public.ist_now()::date + cfg.advance_days then raise exception 'TOO_FAR_AHEAD'; end if;
  end if;

  if public._in_coaching(new.sport, new.start_ts, new.end_ts) then raise exception 'COACHING_HOURS'; end if;

  if exists (select 1 from public.tournament_events e
              where e.is_active and (e.sport is null or e.sport = new.sport) and d between e.starts_on and e.ends_on) then
    raise exception 'TOURNAMENT_DAY';
  end if;

  select b.kind into blk from public.blocked_slots b
   where (b.sport is null or b.sport = new.sport) and (b.court_id is null or b.court_id = new.court_id)
     and tsrange(b.start_ts, b.end_ts) && tsrange(new.start_ts, new.end_ts) limit 1;
  if found then raise exception 'SLOT_BLOCKED:%', blk; end if;

  return new;
end $$;

-- ---------- availability, now using _in_coaching (labels say which game the turf is coached for) ----------
create or replace function public._day_slots(p_sport text, p_date date)
returns table (slot_start time, slot_end time, state text, label text, free_courts int, price numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare cfg public.court_settings; tourney boolean; rate numeric; now_ist timestamp := public.ist_now();
begin
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then return; end if;
  rate := public._rate(p_sport, p_date);
  tourney := exists (select 1 from public.tournament_events e
                      where e.is_active and (e.sport is null or e.sport = p_sport) and p_date between e.starts_on and e.ends_on);
  return query
  with grid as (
    select (p_date + cfg.open_time + (g * cfg.slot_minutes) * interval '1 minute') as s_ts,
           (p_date + cfg.open_time + ((g + 1) * cfg.slot_minutes) * interval '1 minute') as e_ts
      from generate_series(0, 300) g
     where (p_date + cfg.open_time + ((g + 1) * cfg.slot_minutes) * interval '1 minute') <= (p_date + cfg.close_time)
  ), cs as (
    select id from public.courts where sport = p_sport and is_active
  ), per as (
    select gr.s_ts, gr.e_ts, cs.id as court_id,
      exists (select 1 from public.blocked_slots b where (b.sport is null or b.sport = p_sport) and (b.court_id is null or b.court_id = cs.id)
               and tsrange(b.start_ts, b.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as blk,
      exists (select 1 from public.bookings k where k.court_id = cs.id and k.status = 'confirmed'
               and tsrange(k.start_ts, k.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as conf,
      exists (select 1 from public.bookings k where k.court_id = cs.id and k.status = 'pending'
               and tsrange(k.start_ts, k.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as pend
      from grid gr cross join cs
  ), agg as (
    select s_ts, e_ts,
           count(*) filter (where not blk and not conf and not pend)::int as nfree,
           count(*) filter (where blk)::int as nblk,
           count(*) filter (where conf and not blk)::int as nconf,
           count(*) filter (where pend and not blk and not conf)::int as npend
      from per group by s_ts, e_ts
  )
  select a.s_ts::time, a.e_ts::time,
    case
      when a.s_ts <= now_ist then 'past'
      when public._in_coaching(p_sport, a.s_ts, a.e_ts) then 'coaching'
      when tourney then 'blocked'
      when a.nfree > 0 then 'available'
      when a.nblk > 0 and a.nconf = 0 and a.npend = 0 then 'blocked'
      when a.nconf > 0 then 'booked'
      when a.npend > 0 then 'pending'
      else 'blocked' end,
    case
      when a.s_ts <= now_ist then 'Past'
      when public._in_coaching(p_sport, a.s_ts, a.e_ts) then 'Coaching – Unavailable'
      when tourney then 'Unavailable – Tournament Day'
      when a.nfree > 0 then 'Available'
      when a.nblk > 0 and a.nconf = 0 and a.npend = 0 then 'Unavailable – ' || coalesce((
          select case b.kind when 'tournament' then 'Tournament' when 'maintenance' then 'Maintenance' when 'event' then 'Special Event'
                              when 'private_match' then 'Private Match' else 'Blocked' end
            from public.blocked_slots b where (b.sport is null or b.sport = p_sport) and tsrange(b.start_ts, b.end_ts) && tsrange(a.s_ts, a.e_ts) limit 1), 'Blocked')
      when a.nconf > 0 then 'Booked'
      when a.npend > 0 then 'Pending confirmation'
      else 'Unavailable' end,
    a.nfree, round(rate * cfg.slot_minutes / 60.0, 2)
  from agg a order by a.s_ts;
end $$;

-- Operating hours can only change if no future booking falls outside them / inside coaching.
create or replace function public.court_settings_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare refs text; privileged boolean := (current_user in ('postgres', 'supabase_admin') and auth.uid() is null) or public.is_owner();
begin
  if (old.coaching_enabled, old.coaching_start, old.coaching_end) is distinct from (new.coaching_enabled, new.coaching_start, new.coaching_end)
     and not privileged then
    raise exception 'COACHING_PROTECTED: only an owner can change the coaching window';
  end if;
  select string_agg(b.ref, ', ') into refs from public.bookings b
   where b.sport = new.sport and b.status in ('pending', 'confirmed') and b.start_ts > public.ist_now()
     and (
       (new.coaching_enabled and tsrange(b.start_ts, b.end_ts) && tsrange(b.start_ts::date + new.coaching_start, b.start_ts::date + new.coaching_end))
       or (b.start_ts - b.start_ts::date::timestamp) < (new.open_time - time '00:00')
       or (b.end_ts - b.start_ts::date::timestamp) > (new.close_time - time '00:00')
       or (extract(epoch from (b.end_ts - b.start_ts)) / 60)::int % new.slot_minutes <> 0
     );
  if refs is not null then raise exception 'SETTINGS_CONFLICT: existing bookings %', refs; end if;
  return new;
end $$;

-- public config now lists the weekday coaching windows
create or replace function public.get_public_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(cs.sport, jsonb_build_object(
    'open_time', to_char(cs.open_time, 'HH24:MI'), 'close_time', to_char(cs.close_time, 'HH24:MI'),
    'slot_minutes', cs.slot_minutes, 'min_slots', cs.min_slots, 'max_slots', cs.max_slots,
    'advance_days', cs.advance_days, 'hold_minutes', cs.hold_minutes,
    'cancel_cutoff_hours', cs.cancel_cutoff_hours, 'refund_percent', cs.refund_percent,
    'coaching', case when cs.coaching_enabled then jsonb_build_object('start', to_char(cs.coaching_start, 'HH24:MI'), 'end', to_char(cs.coaching_end, 'HH24:MI')) end,
    'coaching_windows', coalesce((select jsonb_agg(jsonb_build_object('weekday', w.weekday, 'start', to_char(w.start_time, 'HH24:MI'), 'end', to_char(w.end_time, 'HH24:MI'), 'label', w.label) order by w.weekday, w.start_time)
                                    from public.coaching_windows w where w.sport = cs.sport), '[]'::jsonb),
    'terms', cs.terms,
    'court_name', (select c.name from public.courts c where c.sport = cs.sport and c.is_active order by c.sort_order limit 1),
    'courts', (select count(*) from public.courts c where c.sport = cs.sport and c.is_active),
    'base_rate', coalesce((select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'base' and p.is_active), 0),
    'weekend_rate', (select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'weekend' and p.is_active)
  )), '{}'::jsonb) from public.court_settings cs
$$;

-- booking JSON now includes the game
create or replace function public._booking_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', b.id, 'ref', b.ref, 'sport', b.sport, 'game', b.game, 'court', c.name, 'status', b.status, 'payment_status', b.payment_status,
    'date', b.start_ts::date, 'start_time', to_char(b.start_ts, 'HH24:MI'), 'end_time', to_char(b.end_ts, 'HH24:MI'),
    'duration_minutes', b.duration_minutes, 'players', b.players, 'special_requests', b.special_requests,
    'rate_per_hour', b.rate_per_hour, 'discount', b.discount_amount, 'promo_code', b.promo_code, 'amount', b.amount,
    'customer_name', cu.name, 'customer_phone', cu.phone, 'customer_email', cu.email,
    'hold_expires_at', b.hold_expires_at, 'seconds_left', case when b.status = 'pending' and b.hold_expires_at is not null
        then greatest(0, extract(epoch from (b.hold_expires_at - now()))::int) end,
    'created_at', b.created_at, 'paid_at', b.paid_at, 'cancelled_at', b.cancelled_at, 'cancel_reason', b.cancel_reason)
  from public.bookings b join public.courts c on c.id = b.court_id join public.customers cu on cu.id = b.customer_id
  where b.id = p_id
$$;

-- =====================================================================================
-- CUSTOMER ACCOUNT FUNCTIONS (signed-in customers; every check is done here, not in the browser)
-- =====================================================================================
create or replace function public.customer_profile() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when auth.uid() is null then null else
    coalesce((select jsonb_build_object('name', c.name, 'phone', c.phone, 'email', c.email) from public.customers c where c.user_id = auth.uid()),
             jsonb_build_object('name', null, 'phone', null, 'email', (select u.email from auth.users u where u.id = auth.uid())))
  end
$$;

create or replace function public.customer_save_profile(p_name text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); v_phone text := public.norm_phone(p_phone); v_email text; other uuid;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_name is null or length(trim(p_name)) < 2 or length(p_name) > 80 then raise exception 'INVALID_NAME'; end if;
  if v_phone is null then raise exception 'INVALID_PHONE'; end if;
  select email into v_email from auth.users where id = uid;
  -- a phone number belongs to one account; an older walk-in / admin record with that phone is adopted
  select user_id into other from public.customers where phone = v_phone;
  if other is not null and other <> uid then raise exception 'PHONE_IN_USE'; end if;
  delete from public.customers c where c.user_id = uid and c.phone <> v_phone
     and not exists (select 1 from public.bookings b where b.customer_id = c.id);
  update public.customers set user_id = null where user_id = uid and phone <> v_phone;
  insert into public.customers (name, phone, email, user_id) values (trim(p_name), v_phone, v_email, uid)
  on conflict (phone) do update set name = excluded.name, email = coalesce(excluded.email, public.customers.email), user_id = uid;
  return public.customer_profile();
end $$;

create or replace function public.customer_create_booking(
  p_sport text, p_game text, p_date date, p_start time, p_slots int, p_players int, p_requests text, p_idem text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); cu public.customers; j jsonb; active int;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_sport not in ('football', 'pickleball') then raise exception 'INVALID_SPORT'; end if;
  if not ((p_sport = 'football' and p_game in ('football', 'cricket')) or (p_sport = 'pickleball' and p_game = 'pickleball')) then
    raise exception 'INVALID_SPORT';
  end if;
  select * into cu from public.customers where user_id = uid;
  if not found then raise exception 'PROFILE_REQUIRED'; end if;
  -- fair use: a single account can hold at most 5 upcoming bookings
  select count(*) into active from public.bookings
   where customer_id = cu.id and status in ('pending', 'confirmed') and end_ts > public.ist_now();
  if active >= 5 then raise exception 'TOO_MANY_BOOKINGS'; end if;
  -- phase 1: no online payment, so the booking is confirmed and paid at the venue
  j := public._create_booking(p_sport, p_date, p_start, p_slots, cu.name, cu.phone, cu.email, p_players, p_requests, null,
                              case when p_idem is null then null else uid::text || ':' || p_idem end, 'customer', true, false);
  update public.bookings set game = p_game where id = (j->>'id')::uuid and game is distinct from p_game;
  return public._booking_json((j->>'id')::uuid);
end $$;

create or replace function public.customer_my_bookings() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(public._booking_json(b.id) order by b.start_ts desc), '[]'::jsonb)
    from public.bookings b join public.customers c on c.id = b.customer_id
   where auth.uid() is not null and c.user_id = auth.uid() and b.status in ('pending', 'confirmed', 'cancelled')
$$;

create or replace function public.customer_cancel_booking(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; cfg public.court_settings;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id
   where bk.id = p_id and c.user_id = auth.uid() for update of bk;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status not in ('pending', 'confirmed') then return public._booking_json(p_id); end if;
  if b.payment_status = 'paid' then raise exception 'CALL_TO_CANCEL'; end if;   -- paid bookings are cancelled by Marina FC (refunds)
  select * into cfg from public.court_settings where sport = b.sport;
  if b.start_ts - public.ist_now() < cfg.cancel_cutoff_hours * interval '1 hour' then raise exception 'CANCEL_TOO_LATE'; end if;
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Cancelled by customer' where id = p_id;
  perform public._audit('booking.cancel_by_customer', 'booking', b.ref, null);
  return public._booking_json(p_id);
end $$;

-- admin: list of bookings with customer + court names in one call (used by the dashboard)
create or replace function public.admin_list_bookings(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(public._booking_json(b.id) || jsonb_build_object('created_by', b.created_by,
            'has_account', c.user_id is not null) order by b.start_ts desc)
     from public.bookings b join public.customers c on c.id = b.customer_id
    where (p_from is null or b.start_ts >= p_from::timestamp) and (p_to is null or b.start_ts < (p_to + 1)::timestamp)), '[]'::jsonb);
end $$;

-- =====================================================================================
-- SECURITY for the new pieces
-- =====================================================================================
alter table public.coaching_windows enable row level security;
revoke all on public.coaching_windows from anon, authenticated;
grant select, insert, update, delete on public.coaching_windows to authenticated;
grant all on public.coaching_windows to service_role;
drop policy if exists admin_read_coaching on public.coaching_windows;
drop policy if exists owner_coaching_w on public.coaching_windows;
create policy admin_read_coaching on public.coaching_windows for select to authenticated using (public.is_admin());
create policy owner_coaching_w    on public.coaching_windows for all    to authenticated using (public.is_owner()) with check (public.is_owner());

revoke all on function public._in_coaching(text, timestamp, timestamp) from public, anon, authenticated;
revoke all on function public.coaching_windows_guard() from public, anon, authenticated;
revoke all on function public.customer_profile() from public, anon;
revoke all on function public.customer_save_profile(text, text) from public, anon;
revoke all on function public.customer_create_booking(text, text, date, time, int, int, text, text) from public, anon;
revoke all on function public.customer_my_bookings() from public, anon;
revoke all on function public.customer_cancel_booking(uuid) from public, anon;
revoke all on function public.admin_list_bookings(date, date) from public, anon;
revoke all on function public._booking_json(uuid) from public, anon, authenticated;
revoke all on function public.bookings_guard() from public, anon, authenticated;
revoke all on function public._day_slots(text, date) from public, anon, authenticated;
revoke all on function public.court_settings_guard() from public, anon, authenticated;
revoke all on function public.get_public_config() from public;
grant execute on function public.get_public_config() to anon, authenticated;
grant execute on function public.customer_profile()                to authenticated;
grant execute on function public.customer_save_profile(text, text) to authenticated;
grant execute on function public.customer_create_booking(text, text, date, time, int, int, text, text) to authenticated;
grant execute on function public.customer_my_bookings()            to authenticated;
grant execute on function public.customer_cancel_booking(uuid)     to authenticated;
grant execute on function public.admin_list_bookings(date, date)   to authenticated;

-- =====================================================================================
-- NEW RULES: open 24 hours, 30-minute grid, minimum 1 h on the turf and 30 min on pickleball,
-- coaching Mon–Sat 4:30–6 PM and Sunday 5–6 PM on the turf (football + cricket).
-- Bookings must end by midnight (a late-night session that runs past 12 AM is booked as two bookings).
-- =====================================================================================
update public.court_settings set coaching_enabled = false where sport = 'football';
update public.court_settings set open_time = '00:00', close_time = '24:00', slot_minutes = 30, min_slots = 2, max_slots = 8,
  terms = E'1. Bookings are confirmed instantly. Payment is collected at the venue for now.\n2. Minimum booking is 1 hour on the turf (football or cricket).\n3. The turf is reserved for coaching Monday to Saturday 4:30–6:00 PM and Sunday 5:00–6:00 PM.\n4. Cancel from My bookings at least 24 hours before the start time.\n5. Please arrive 10 minutes early. Time lost by late arrival is not extended.\n6. Marina FC may cancel for weather, maintenance or tournaments.'
  where sport = 'football';
update public.court_settings set open_time = '00:00', close_time = '24:00', slot_minutes = 30, min_slots = 1, max_slots = 6,
  terms = E'1. Bookings are confirmed instantly. Payment is collected at the venue for now.\n2. Minimum booking is 30 minutes.\n3. Please cancel from My bookings at least 2 hours ahead if you cannot attend, so others can play.\n4. Repeated no-shows may lead to booking restrictions.'
  where sport = 'pickleball';

insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '16:30', '18:00', 'Coaching' from generate_series(1, 6) d
 where not exists (select 1 from public.coaching_windows where sport = 'football');
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', 0, '17:00', '18:00', 'Coaching'
 where not exists (select 1 from public.coaching_windows where sport = 'football' and weekday = 0);

update public.courts set name = 'Turf (Football / Cricket)' where slug = 'football-turf' and name = 'Football Turf';

-- =====================================================================================
-- ADMIN additions: collect payment at the venue, manual bookings with a game
-- =====================================================================================
create or replace function public.admin_mark_paid(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into b from public.bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status <> 'confirmed' or b.payment_status not in ('unpaid', 'failed') then raise exception 'INVALID_STATE'; end if;
  update public.bookings set payment_status = 'paid', paid_at = now() where id = p_id;
  perform public._audit('booking.paid_at_venue', 'booking', b.ref, null);
  return public._booking_json(p_id);
end $$;

create or replace function public.admin_create_booking_game(
  p_sport text, p_game text, p_date date, p_start time, p_slots int, p_name text, p_phone text, p_email text,
  p_players int, p_requests text, p_mark_paid boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if not ((p_sport = 'football' and p_game in ('football', 'cricket')) or (p_sport = 'pickleball' and p_game = 'pickleball')) then
    raise exception 'INVALID_SPORT';
  end if;
  j := public._create_booking(p_sport, p_date, p_start, p_slots, p_name, p_phone, p_email, p_players, p_requests, null, null, 'admin', true, p_mark_paid);
  update public.bookings set game = p_game where id = (j->>'id')::uuid;
  j := public._booking_json((j->>'id')::uuid);
  perform public._audit('booking.create', 'booking', j->>'ref', j);
  return j;
end $$;

revoke all on function public.admin_mark_paid(uuid) from public, anon;
revoke all on function public.admin_create_booking_game(text, text, date, time, int, text, text, text, int, text, boolean) from public, anon;
grant execute on function public.admin_mark_paid(uuid) to authenticated;
grant execute on function public.admin_create_booking_game(text, text, date, time, int, text, text, text, int, text, boolean) to authenticated;


-- ================= 007_advance_payment.sql =================
-- =====================================================================================
-- 007: 40% ADVANCE ONLINE, 60% AT THE VENUE (demo payment for now)
--
-- * A customer booking with a price is first HELD (status 'pending') for hold_minutes.
-- * The customer pays the advance (advance_percent of the total, default 40%) on the checkout screen.
--   While payment_config.mode = 'demo' the checkout is a simulation: no money moves, no card details
--   ever reach the server, and the transaction is stored with provider 'demo'.
-- * After the advance the booking is confirmed with payment_status 'advance_paid'.
-- * The balance is collected at the venue; the admin presses "Collect balance" => 'paid'.
-- * Switching to Razorpay later = set mode to 'razorpay' and deploy the Edge Functions; the demo RPC
--   then refuses to run.
-- =====================================================================================

-- ---------- settings ----------
create table if not exists public.payment_config (
  id   int primary key default 1 check (id = 1),
  mode text not null default 'demo' check (mode in ('demo', 'razorpay')),
  updated_at timestamptz not null default now()
);
insert into public.payment_config (id, mode) values (1, 'demo') on conflict (id) do nothing;
alter table public.payment_config enable row level security;
revoke all on public.payment_config from anon, authenticated;
grant select, update on public.payment_config to authenticated;
grant all on public.payment_config to service_role;
drop policy if exists admin_read_paycfg on public.payment_config;
drop policy if exists owner_write_paycfg on public.payment_config;
create policy admin_read_paycfg  on public.payment_config for select to authenticated using (public.is_admin());
create policy owner_write_paycfg on public.payment_config for update to authenticated using (public.is_owner()) with check (public.is_owner());

alter table public.court_settings add column if not exists advance_percent int not null default 40;
do $$ begin
  alter table public.court_settings add constraint court_settings_advance_pct check (advance_percent between 0 and 100);
exception when duplicate_object then null; end $$;

-- ---------- bookings: what was asked in advance and what has been paid so far ----------
alter table public.bookings add column if not exists advance_amount numeric(10,2) not null default 0;
alter table public.bookings add column if not exists amount_paid    numeric(10,2) not null default 0;
alter table public.bookings add column if not exists balance_paid_at timestamptz;

-- payment_status gains 'advance_paid'
do $$ declare c text; begin
  for c in select conname from pg_constraint
            where conrelid = 'public.bookings'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%payment_status%'
  loop execute format('alter table public.bookings drop constraint %I', c); end loop;
end $$;
alter table public.bookings add constraint bookings_payment_status_check
  check (payment_status in ('not_required', 'unpaid', 'advance_paid', 'paid', 'failed', 'refund_due', 'refunded'));

-- whenever a booking becomes fully paid (any path: admin confirm, venue collection, gateway), record the full amount
create or replace function public.bookings_paid_sync() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.payment_status = 'paid' and new.amount_paid < new.amount then new.amount_paid := new.amount; end if;
  return new;
end $$;
drop trigger if exists bookings_paid_sync on public.bookings;
create trigger bookings_paid_sync before insert or update of payment_status, amount on public.bookings
  for each row execute function public.bookings_paid_sync();
revoke all on function public.bookings_paid_sync() from public, anon, authenticated;

-- bookings that were already paid in full keep their numbers consistent
update public.bookings set amount_paid = amount where payment_status = 'paid' and amount_paid = 0;

-- ---------- JSON shape used by every screen ----------
create or replace function public._booking_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', b.id, 'ref', b.ref, 'sport', b.sport, 'game', b.game, 'court', c.name, 'status', b.status, 'payment_status', b.payment_status,
    'date', b.start_ts::date, 'start_time', to_char(b.start_ts, 'HH24:MI'), 'end_time', to_char(b.end_ts, 'HH24:MI'),
    'duration_minutes', b.duration_minutes, 'players', b.players, 'special_requests', b.special_requests,
    'rate_per_hour', b.rate_per_hour, 'discount', b.discount_amount, 'promo_code', b.promo_code, 'amount', b.amount,
    'advance_amount', b.advance_amount, 'amount_paid', b.amount_paid, 'balance_due', greatest(b.amount - b.amount_paid, 0),
    'payment_method', (select t.method from public.payment_transactions t where t.booking_id = b.id and t.status = 'paid' order by t.created_at desc limit 1),
    'payment_provider', (select t.provider from public.payment_transactions t where t.booking_id = b.id and t.status = 'paid' order by t.created_at desc limit 1),
    'customer_name', cu.name, 'customer_phone', cu.phone, 'customer_email', cu.email,
    'hold_expires_at', b.hold_expires_at, 'seconds_left', case when b.status = 'pending' and b.hold_expires_at is not null
        then greatest(0, extract(epoch from (b.hold_expires_at - now()))::int) end,
    'created_at', b.created_at, 'paid_at', b.paid_at, 'balance_paid_at', b.balance_paid_at,
    'cancelled_at', b.cancelled_at, 'cancel_reason', b.cancel_reason)
  from public.bookings b join public.courts c on c.id = b.court_id join public.customers cu on cu.id = b.customer_id
  where b.id = p_id
$$;

-- ---------- public config: advance % and payment mode ----------
create or replace function public.get_public_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(cs.sport, jsonb_build_object(
    'open_time', to_char(cs.open_time, 'HH24:MI'), 'close_time', to_char(cs.close_time, 'HH24:MI'),
    'slot_minutes', cs.slot_minutes, 'min_slots', cs.min_slots, 'max_slots', cs.max_slots,
    'advance_days', cs.advance_days, 'hold_minutes', cs.hold_minutes,
    'cancel_cutoff_hours', cs.cancel_cutoff_hours, 'refund_percent', cs.refund_percent,
    'coaching', case when cs.coaching_enabled then jsonb_build_object('start', to_char(cs.coaching_start, 'HH24:MI'), 'end', to_char(cs.coaching_end, 'HH24:MI')) end,
    'coaching_windows', coalesce((select jsonb_agg(jsonb_build_object('weekday', w.weekday, 'start', to_char(w.start_time, 'HH24:MI'), 'end', to_char(w.end_time, 'HH24:MI'), 'label', w.label) order by w.weekday, w.start_time)
                                    from public.coaching_windows w where w.sport = cs.sport), '[]'::jsonb),
    'terms', cs.terms,
    'court_name', (select c.name from public.courts c where c.sport = cs.sport and c.is_active order by c.sort_order limit 1),
    'courts', (select count(*) from public.courts c where c.sport = cs.sport and c.is_active),
    'base_rate', coalesce((select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'base' and p.is_active), 0),
    'weekend_rate', (select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'weekend' and p.is_active),
    'advance_percent', cs.advance_percent,
    'payment_mode', (select pc.mode from public.payment_config pc where pc.id = 1)
  )), '{}'::jsonb) from public.court_settings cs
$$;

-- ---------- customer: create a booking (held until the advance is paid) ----------
create or replace function public.customer_create_booking(
  p_sport text, p_game text, p_date date, p_start time, p_slots int, p_players int, p_requests text, p_idem text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); cu public.customers; j jsonb; active int; pct int; bid uuid;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_sport not in ('football', 'pickleball') then raise exception 'INVALID_SPORT'; end if;
  if not ((p_sport = 'football' and p_game in ('football', 'cricket')) or (p_sport = 'pickleball' and p_game = 'pickleball')) then
    raise exception 'INVALID_SPORT';
  end if;
  select * into cu from public.customers where user_id = uid;
  if not found then raise exception 'PROFILE_REQUIRED'; end if;
  perform public.release_expired_holds();
  -- fair use: a single account can hold at most 5 upcoming bookings
  select count(*) into active from public.bookings
   where customer_id = cu.id and status in ('pending', 'confirmed') and end_ts > public.ist_now();
  if active >= 5 then raise exception 'TOO_MANY_BOOKINGS'; end if;
  select advance_percent into pct from public.court_settings where sport = p_sport;
  -- paid bookings are held until the advance is paid; free bookings are confirmed straight away
  j := public._create_booking(p_sport, p_date, p_start, p_slots, cu.name, cu.phone, cu.email, p_players, p_requests, null,
                              case when p_idem is null then null else uid::text || ':' || p_idem end, 'customer',
                              coalesce(pct, 0) = 0, false);
  bid := (j->>'id')::uuid;
  update public.bookings set game = p_game,
         advance_amount = case when amount = 0 then 0 else least(amount, ceil(amount * coalesce(pct, 0) / 100.0)) end
   where id = bid and status in ('pending', 'confirmed') and amount_paid = 0;
  return public._booking_json(bid);
end $$;

-- ---------- customer: DEMO payment of the advance (no money moves) ----------
create or replace function public.customer_demo_pay_advance(p_id uuid, p_method text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; mode text;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  select pc.mode into mode from public.payment_config pc where pc.id = 1;
  if mode is distinct from 'demo' then raise exception 'PAYMENT_MODE'; end if;
  if p_method not in ('upi', 'card', 'netbanking') then raise exception 'INVALID_INPUT'; end if;
  perform public.release_expired_holds();
  select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id
   where bk.id = p_id and c.user_id = auth.uid() for update of bk;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status = 'confirmed' and b.amount_paid > 0 then return public._booking_json(p_id); end if;   -- double tap
  if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
  insert into public.payment_transactions (booking_id, provider, provider_order_id, provider_payment_id, amount_paise, status, method, raw)
  values (b.id, 'demo', 'demo_order_' || replace(gen_random_uuid()::text, '-', ''), 'demo_pay_' || replace(gen_random_uuid()::text, '-', ''),
          round(b.advance_amount * 100), 'paid', p_method, jsonb_build_object('note', 'Demo payment. No money was charged.'));
  update public.bookings set status = 'confirmed', hold_expires_at = null, paid_at = now(), amount_paid = b.advance_amount,
         payment_status = case when b.advance_amount >= b.amount then 'paid' else 'advance_paid' end
   where id = p_id;
  perform public._audit('booking.advance_paid_demo', 'booking', b.ref, jsonb_build_object('method', p_method, 'amount', b.advance_amount));
  return public._booking_json(p_id);
end $$;

-- ---------- customer: cancel (an unpaid hold can always be dropped) ----------
create or replace function public.customer_cancel_booking(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; cfg public.court_settings;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id
   where bk.id = p_id and c.user_id = auth.uid() for update of bk;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status not in ('pending', 'confirmed') then return public._booking_json(p_id); end if;
  if b.status = 'pending' and b.amount_paid = 0 then
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Advance not paid' where id = p_id;
    return public._booking_json(p_id);
  end if;
  if b.amount_paid > 0 then raise exception 'CALL_TO_CANCEL'; end if;   -- money was paid: Marina FC handles the refund
  select * into cfg from public.court_settings where sport = b.sport;
  if b.start_ts - public.ist_now() < cfg.cancel_cutoff_hours * interval '1 hour' then raise exception 'CANCEL_TOO_LATE'; end if;
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Cancelled by customer' where id = p_id;
  perform public._audit('booking.cancel_by_customer', 'booking', b.ref, null);
  return public._booking_json(p_id);
end $$;

-- ---------- admin: collect the balance at the venue ----------
create or replace function public.admin_mark_paid(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into b from public.bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status <> 'confirmed' or b.payment_status not in ('unpaid', 'failed', 'advance_paid') then raise exception 'INVALID_STATE'; end if;
  update public.bookings set payment_status = 'paid', amount_paid = amount, balance_paid_at = now(), paid_at = coalesce(paid_at, now())
   where id = p_id;
  perform public._audit('booking.balance_collected', 'booking', b.ref, jsonb_build_object('amount', b.amount - b.amount_paid));
  return public._booking_json(p_id);
end $$;

-- admin bookings created as "paid" record the full amount as collected
create or replace function public.admin_create_booking_game(
  p_sport text, p_game text, p_date date, p_start time, p_slots int, p_name text, p_phone text, p_email text,
  p_players int, p_requests text, p_mark_paid boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if not ((p_sport = 'football' and p_game in ('football', 'cricket')) or (p_sport = 'pickleball' and p_game = 'pickleball')) then
    raise exception 'INVALID_SPORT';
  end if;
  j := public._create_booking(p_sport, p_date, p_start, p_slots, p_name, p_phone, p_email, p_players, p_requests, null, null, 'admin', true, p_mark_paid);
  update public.bookings set game = p_game,
         amount_paid = case when payment_status = 'paid' then amount else 0 end,
         balance_paid_at = case when payment_status = 'paid' then now() end
   where id = (j->>'id')::uuid;
  j := public._booking_json((j->>'id')::uuid);
  perform public._audit('booking.create', 'booking', j->>'ref', j);
  return j;
end $$;

-- ---------- admin dashboard numbers: money actually received (advances + balances) ----------
create or replace function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare today date := public.ist_now()::date; mstart date := date_trunc('month', public.ist_now())::date;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return jsonb_build_object(
    'bookings_today',    (select count(*) from public.bookings where start_ts::date = today and status in ('pending', 'confirmed')),
    'upcoming',          (select count(*) from public.bookings where start_ts > public.ist_now() and status = 'confirmed'),
    'football_total',    (select count(*) from public.bookings where sport = 'football' and status = 'confirmed'),
    'pickleball_total',  (select count(*) from public.bookings where sport = 'pickleball' and status = 'confirmed'),
    'revenue_today',     coalesce((select sum(amount_paid) from public.bookings where amount_paid > 0 and status <> 'cancelled'
                                     and (coalesce(balance_paid_at, paid_at) at time zone 'Asia/Kolkata')::date = today), 0),
    'revenue_month',     coalesce((select sum(amount_paid) from public.bookings where amount_paid > 0 and status <> 'cancelled'
                                     and (coalesce(balance_paid_at, paid_at) at time zone 'Asia/Kolkata')::date >= mstart), 0),
    'pending_payments',  (select count(*) from public.bookings where status = 'confirmed' and payment_status in ('unpaid', 'advance_paid')),
    'pending_amount',    coalesce((select sum(amount - amount_paid) from public.bookings where status = 'confirmed' and payment_status in ('unpaid', 'advance_paid')), 0),
    'refunds_due',       (select count(*) from public.bookings where payment_status = 'refund_due'),
    'cancelled',         (select count(*) from public.bookings where status = 'cancelled'));
end $$;

-- ---------- terms mention the advance ----------
update public.court_settings set
  terms = E'1. Pay 40% of the booking amount online as an advance to confirm your slot. The remaining 60% is paid at the venue before you start playing.\n2. Your slot is held for 10 minutes while you pay the advance.\n3. Minimum booking is 1 hour on the turf (football or cricket).\n4. The turf is reserved for coaching Monday to Saturday 4:30–6:00 PM and Sunday 5:00–6:00 PM.\n5. To cancel a booking with an advance paid, please call Marina FC at least 24 hours before the start time.\n6. Please arrive 10 minutes early. Time lost by late arrival is not extended.\n7. Marina FC may cancel for weather, maintenance or tournaments.'
  where sport = 'football' and terms like '1. Bookings are confirmed instantly.%';
update public.court_settings set
  terms = E'1. Paid sessions need a 40% advance online to confirm; the rest is paid at the venue before play.\n2. Minimum booking is 30 minutes.\n3. Please cancel from My bookings at least 2 hours ahead if you cannot attend, so others can play.\n4. Repeated no-shows may lead to booking restrictions.'
  where sport = 'pickleball' and terms like '1. Bookings are confirmed instantly.%';

-- ---------- security ----------
revoke all on function public.customer_demo_pay_advance(uuid, text) from public, anon;
grant execute on function public.customer_demo_pay_advance(uuid, text) to authenticated;
revoke all on function public.customer_create_booking(text, text, date, time, int, int, text, text) from public, anon;
grant execute on function public.customer_create_booking(text, text, date, time, int, int, text, text) to authenticated;
revoke all on function public.customer_cancel_booking(uuid) from public, anon;
grant execute on function public.customer_cancel_booking(uuid) to authenticated;
revoke all on function public.admin_mark_paid(uuid) from public, anon;
grant execute on function public.admin_mark_paid(uuid) to authenticated;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
revoke all on function public._booking_json(uuid) from public, anon, authenticated;
revoke all on function public.get_public_config() from public;
grant execute on function public.get_public_config() to anon, authenticated;


-- ================= 008_price_slab.sql =================
-- =====================================================================================
-- 008: MARINA FC PRICE SLAB
--
-- * The turf can be booked whole (7v7, "double court") or as one of two halves (5v5, "single court").
--   Two 5v5 games can run side by side; a 7v7 booking takes both halves. The database enforces this:
--   every court covers "units" of a court group (full turf = units 0–2, half A = 0–1, half B = 1–2) and
--   no two active bookings may overlap in time on overlapping units of the same group.
-- * Prices come from price_rules: per sport/size, weekday or weekend (Sat + Sun), a time-of-day band,
--   a price for 1 hour and a price for 30 minutes. A booking is priced hour by hour from its start,
--   plus the 30-minute price for a remaining half hour.
-- * offers: a % discount for play dates in a window (the inaugural 20% runs 21 Dec 2026 – 19 Jan 2027).
--   If a promo code is also used, the larger discount applies.
-- =====================================================================================

-- ---------- courts: size, group and the units each one covers ----------
alter table public.courts add column if not exists size text;
alter table public.courts add column if not exists court_group text;
alter table public.courts add column if not exists units int4range not null default int4range(0, 1);
do $$ begin
  alter table public.courts add constraint courts_size_check check (size is null or size in ('7v7', '5v5'));
exception when duplicate_object then null; end $$;

update public.courts set size = '7v7', court_group = 'turf', units = int4range(0, 2), name = 'Full turf (7v7)'
 where slug = 'football-turf';
insert into public.courts (slug, name, sport, sort_order, size, court_group, units) values
  ('football-half-a', 'Half turf A (5v5)', 'football', 2, '5v5', 'turf', int4range(0, 1)),
  ('football-half-b', 'Half turf B (5v5)', 'football', 3, '5v5', 'turf', int4range(1, 2))
on conflict (slug) do nothing;
-- any other court is its own group (e.g. the pickleball court)
update public.courts set court_group = 'court-' || slug where court_group is null;
alter table public.courts alter column court_group set not null;

create or replace function public.courts_group_default() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.court_group is null then new.court_group := 'court-' || new.slug; end if;
  return new;
end $$;
drop trigger if exists trg_courts_group on public.courts;
create trigger trg_courts_group before insert on public.courts for each row execute function public.courts_group_default();
revoke all on function public.courts_group_default() from public, anon, authenticated;

-- ---------- bookings carry their court's size / group / units (kept in sync by a trigger) ----------
alter table public.bookings add column if not exists size text;
alter table public.bookings add column if not exists court_group text;
alter table public.bookings add column if not exists units int4range;
alter table public.bookings add column if not exists offer_label text;

create or replace function public.bookings_court_sync() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare c public.courts;
begin
  select * into c from public.courts where id = new.court_id;
  if found then new.size := c.size; new.court_group := c.court_group; new.units := c.units; end if;
  return new;
end $$;
drop trigger if exists trg_bookings_court_sync on public.bookings;
create trigger trg_bookings_court_sync before insert or update of court_id on public.bookings
  for each row execute function public.bookings_court_sync();
revoke all on function public.bookings_court_sync() from public, anon, authenticated;

update public.bookings b set size = c.size, court_group = c.court_group, units = c.units
  from public.courts c where c.id = b.court_id and (b.court_group is null or b.units is null);
alter table public.bookings alter column court_group set not null;
alter table public.bookings alter column units set not null;

-- THE double-booking guarantee, now aware of half courts
alter table public.bookings drop constraint if exists bookings_no_overlap;
alter table public.bookings add constraint bookings_no_overlap exclude using gist (
  court_group with =,
  units with &&,
  tsrange(start_ts, end_ts) with &&
) where (status in ('pending', 'confirmed'));

-- does a block placed on court p_block (null = every court) cover court p_court?
create or replace function public._block_hits(p_block uuid, p_court uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_block is null or exists (select 1 from public.courts a join public.courts b on a.court_group = b.court_group and a.units && b.units
                                     where a.id = p_block and b.id = p_court)
$$;
revoke all on function public._block_hits(uuid, uuid) from public, anon, authenticated;

create or replace function public._default_size(p_sport text) returns text
language sql immutable as $$ select case when p_sport = 'football' then '7v7' end $$;

-- ---------- price table ----------
create table if not exists public.price_rules (
  id         uuid primary key default gen_random_uuid(),
  sport      text not null check (sport in ('football', 'pickleball')),
  size       text check (size is null or size in ('7v7', '5v5')),
  day_type   text not null check (day_type in ('weekday', 'weekend')),
  from_time  time not null default '00:00',
  to_time    time not null default '00:00',       -- to_time <= from_time means "through midnight" (00:00–00:00 = all day)
  price_60   numeric(10,2) not null check (price_60 >= 0),
  price_30   numeric(10,2) not null check (price_30 >= 0),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.price_rules enable row level security;
revoke all on public.price_rules from anon, authenticated;
grant select, insert, update, delete on public.price_rules to authenticated;
grant all on public.price_rules to service_role;
drop policy if exists admin_read_price_rules on public.price_rules;
drop policy if exists owner_price_rules_w on public.price_rules;
create policy admin_read_price_rules on public.price_rules for select to authenticated using (public.is_admin());
create policy owner_price_rules_w    on public.price_rules for all    to authenticated using (public.is_owner()) with check (public.is_owner());

insert into public.price_rules (sport, size, day_type, from_time, to_time, price_60, price_30, sort_order)
select * from (values
  ('football', '7v7', 'weekday', time '00:00', time '00:00', 2000, 1000, 1),
  ('football', '7v7', 'weekend', time '00:00', time '00:00', 2400, 1200, 2),
  ('football', '5v5', 'weekday', time '00:00', time '00:00', 1000,  500, 3),
  ('football', '5v5', 'weekend', time '00:00', time '00:00', 1200,  600, 4),
  ('pickleball', null::text, 'weekday', time '06:00', time '17:00', 500, 400, 5),
  ('pickleball', null::text, 'weekday', time '17:00', time '06:00', 600, 400, 6),
  ('pickleball', null::text, 'weekend', time '00:00', time '00:00', 600, 400, 7)
) v(sport, size, day_type, from_time, to_time, price_60, price_30, sort_order)
where not exists (select 1 from public.price_rules);

-- ---------- offers ----------
create table if not exists public.offers (
  id          uuid primary key default gen_random_uuid(),
  label       text not null,
  percent_off int not null check (percent_off between 1 and 100),
  starts_on   date not null,
  ends_on     date not null,
  sport       text check (sport is null or sport in ('football', 'pickleball')),   -- null = every sport
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
alter table public.offers enable row level security;
revoke all on public.offers from anon, authenticated;
grant select, insert, update, delete on public.offers to authenticated;
grant all on public.offers to service_role;
drop policy if exists admin_read_offers on public.offers;
drop policy if exists owner_offers_w on public.offers;
create policy admin_read_offers on public.offers for select to authenticated using (public.is_admin());
create policy owner_offers_w    on public.offers for all    to authenticated using (public.is_owner()) with check (public.is_owner());
insert into public.offers (label, percent_off, starts_on, ends_on)
select 'Inaugural offer', 20, date '2026-12-21', date '2027-01-19'
 where not exists (select 1 from public.offers);

-- ---------- pricing functions ----------
create or replace function public._price_rule(p_sport text, p_size text, p_ts timestamp) returns public.price_rules
language sql stable security definer set search_path = public, pg_temp as $$
  select r.* from public.price_rules r
   where r.sport = p_sport and r.size is not distinct from (case when p_sport = 'football' then coalesce(p_size, '7v7') end)
     and r.day_type = case when extract(dow from p_ts) in (0, 6) then 'weekend' else 'weekday' end
     and case when r.from_time < r.to_time then p_ts::time >= r.from_time and p_ts::time < r.to_time
              else p_ts::time >= r.from_time or p_ts::time < r.to_time end
   order by r.sort_order, r.created_at limit 1
$$;

-- price before discounts: whole hours at the hourly price of the hour they start in, then a half hour if left
create or replace function public._price(p_sport text, p_size text, p_start timestamp, p_minutes int) returns numeric
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t timestamp := p_start; left_m int := p_minutes; total numeric := 0; r public.price_rules; legacy numeric;
begin
  if not exists (select 1 from public.price_rules where sport = p_sport) then
    legacy := public._rate(p_sport, p_start::date);                           -- no price table: old flat hourly rate
    return round(legacy * p_minutes / 60.0, 2);
  end if;
  while left_m >= 60 loop
    r := public._price_rule(p_sport, p_size, t);
    total := total + coalesce(r.price_60, 0);
    t := t + interval '60 minutes'; left_m := left_m - 60;
  end loop;
  if left_m > 0 then
    r := public._price_rule(p_sport, p_size, t);
    total := total + round(coalesce(r.price_30, 0) * left_m / 30.0, 2);
  end if;
  return total;
end $$;

create or replace function public._offer(p_sport text, p_date date) returns public.offers
language sql stable security definer set search_path = public, pg_temp as $$
  select o.* from public.offers o
   where o.is_active and (o.sport is null or o.sport = p_sport) and p_date between o.starts_on and o.ends_on
   order by o.percent_off desc limit 1
$$;

create or replace function public.get_quote2(p_sport text, p_size text, p_date date, p_start time, p_slots int, p_promo text default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cfg public.court_settings; mins int; sub numeric; o public.offers; o_disc numeric := 0;
        ppct int; plabel text; p_disc numeric := 0; promo_ok boolean := false; disc numeric; use_promo boolean;
begin
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then raise exception 'INVALID_SPORT'; end if;
  mins := greatest(coalesce(p_slots, 1), 1) * cfg.slot_minutes;
  sub := public._price(p_sport, p_size, p_date + coalesce(p_start, time '00:00'), mins);
  o := public._offer(p_sport, p_date);
  if o.id is not null then o_disc := round(sub * o.percent_off / 100.0, 2); end if;
  if p_promo is not null and length(trim(p_promo)) > 0 then
    select percent_off, label into ppct, plabel from public.pricing_settings
     where sport = p_sport and kind = 'promo' and is_active and upper(promo_code) = upper(trim(p_promo))
       and (valid_from is null or p_date >= valid_from) and (valid_to is null or p_date <= valid_to);
    if found then promo_ok := true; p_disc := round(sub * ppct / 100.0, 2); end if;
  end if;
  use_promo := promo_ok and p_disc > o_disc;
  disc := greatest(o_disc, p_disc);
  return jsonb_build_object('rate_per_hour', round(sub * 60.0 / mins, 2), 'minutes', mins, 'subtotal', sub, 'discount', disc, 'total', sub - disc,
    'requires_payment', (sub - disc) > 0,
    'offer_label', case when o.id is not null and not use_promo then o.label end,
    'offer_percent', case when o.id is not null and not use_promo then o.percent_off end,
    'promo_applied', use_promo, 'promo_label', case when use_promo then plabel end,
    'promo_error', case when p_promo is not null and length(trim(p_promo)) > 0 and not promo_ok then 'INVALID_PROMO' end);
end $$;

-- the old quote (used by the later-phase Edge Function) now follows the price table too
create or replace function public.get_quote(p_sport text, p_date date, p_slots int, p_promo text default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public.get_quote2(p_sport, null, p_date, null, p_slots, p_promo)
$$;

-- public price check for the booking page
create or replace function public.get_price(p_sport text, p_size text, p_date date, p_start time, p_slots int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_sport not in ('football', 'pickleball') or p_date is null or p_slots is null or p_slots < 1 or p_slots > 48 then raise exception 'INVALID_INPUT'; end if;
  if p_size is not null and p_size not in ('7v7', '5v5') then raise exception 'INVALID_INPUT'; end if;
  return public.get_quote2(p_sport, p_size, p_date, p_start, p_slots, null) - 'promo_error';
end $$;

-- ---------- guard: blocks on a court also block the courts that share its ground ----------
create or replace function public.bookings_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.court_settings; c public.courts; d date; s_off interval; e_off interval; mins int; kslots int; blk text;
begin
  if new.status not in ('pending', 'confirmed') then return new; end if;
  if tg_op = 'UPDATE' and old.status in ('pending', 'confirmed')
     and old.start_ts = new.start_ts and old.end_ts = new.end_ts and old.court_id = new.court_id then
    return new;
  end if;

  select * into c from public.courts where id = new.court_id;
  if not found or not c.is_active then raise exception 'COURT_UNAVAILABLE'; end if;
  if c.sport <> new.sport then raise exception 'COURT_SPORT_MISMATCH'; end if;
  select * into cfg from public.court_settings where sport = new.sport;
  if not found then raise exception 'INVALID_SPORT'; end if;

  d := new.start_ts::date;
  if new.end_ts <= new.start_ts or new.end_ts > (d + 1)::timestamp then raise exception 'INVALID_RANGE'; end if;
  s_off := new.start_ts - d::timestamp;
  e_off := new.end_ts - d::timestamp;

  if s_off < (cfg.open_time - time '00:00') or e_off > (cfg.close_time - time '00:00') then raise exception 'OUTSIDE_HOURS'; end if;

  mins := (extract(epoch from (new.end_ts - new.start_ts)) / 60)::int;
  if mins % cfg.slot_minutes <> 0
     or ((extract(epoch from (s_off - (cfg.open_time - time '00:00'))) / 60)::int % cfg.slot_minutes) <> 0 then
    raise exception 'INVALID_DURATION';
  end if;
  kslots := mins / cfg.slot_minutes;
  if kslots < cfg.min_slots or kslots > cfg.max_slots then raise exception 'INVALID_DURATION'; end if;

  if tg_op = 'INSERT' or old.status not in ('pending', 'confirmed') or old.start_ts <> new.start_ts then
    if new.start_ts <= public.ist_now() then raise exception 'PAST_SLOT'; end if;
    if d > public.ist_now()::date + cfg.advance_days then raise exception 'TOO_FAR_AHEAD'; end if;
  end if;

  if public._in_coaching(new.sport, new.start_ts, new.end_ts) then raise exception 'COACHING_HOURS'; end if;

  if exists (select 1 from public.tournament_events e
              where e.is_active and (e.sport is null or e.sport = new.sport) and d between e.starts_on and e.ends_on) then
    raise exception 'TOURNAMENT_DAY';
  end if;

  select b.kind into blk from public.blocked_slots b
   where (b.sport is null or b.sport = new.sport) and public._block_hits(b.court_id, new.court_id)
     and tsrange(b.start_ts, b.end_ts) && tsrange(new.start_ts, new.end_ts) limit 1;
  if found then raise exception 'SLOT_BLOCKED:%', blk; end if;

  return new;
end $$;

-- ---------- availability per court size ----------
drop function if exists public.get_day_slots(text, date);
drop function if exists public._day_slots(text, date);

create or replace function public._day_slots(p_sport text, p_date date, p_size text default null)
returns table (slot_start time, slot_end time, state text, label text, free_courts int, price numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare cfg public.court_settings; tourney boolean; now_ist timestamp := public.ist_now(); v_size text;
begin
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then return; end if;
  v_size := coalesce(p_size, public._default_size(p_sport));
  tourney := exists (select 1 from public.tournament_events e
                      where e.is_active and (e.sport is null or e.sport = p_sport) and p_date between e.starts_on and e.ends_on);
  return query
  with grid as (
    select (p_date + cfg.open_time + (g * cfg.slot_minutes) * interval '1 minute') as s_ts,
           (p_date + cfg.open_time + ((g + 1) * cfg.slot_minutes) * interval '1 minute') as e_ts
      from generate_series(0, 300) g
     where (p_date + cfg.open_time + ((g + 1) * cfg.slot_minutes) * interval '1 minute') <= (p_date + cfg.close_time)
  ), cs as (
    select id, court_group, units from public.courts
     where sport = p_sport and is_active and size is not distinct from v_size
  ), per as (
    select gr.s_ts, gr.e_ts, cs.id as court_id,
      exists (select 1 from public.blocked_slots b where (b.sport is null or b.sport = p_sport) and public._block_hits(b.court_id, cs.id)
               and tsrange(b.start_ts, b.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as blk,
      exists (select 1 from public.bookings k where k.court_group = cs.court_group and k.units && cs.units and k.status = 'confirmed'
               and tsrange(k.start_ts, k.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as conf,
      exists (select 1 from public.bookings k where k.court_group = cs.court_group and k.units && cs.units and k.status = 'pending'
               and tsrange(k.start_ts, k.end_ts) && tsrange(gr.s_ts, gr.e_ts)) as pend
      from grid gr cross join cs
  ), agg as (
    select s_ts, e_ts,
           count(*) filter (where not blk and not conf and not pend)::int as nfree,
           count(*) filter (where blk)::int as nblk,
           count(*) filter (where conf and not blk)::int as nconf,
           count(*) filter (where pend and not blk and not conf)::int as npend
      from per group by s_ts, e_ts
  )
  select a.s_ts::time, a.e_ts::time,
    case
      when a.s_ts <= now_ist then 'past'
      when public._in_coaching(p_sport, a.s_ts, a.e_ts) then 'coaching'
      when tourney then 'blocked'
      when a.nfree > 0 then 'available'
      when a.nblk > 0 and a.nconf = 0 and a.npend = 0 then 'blocked'
      when a.nconf > 0 then 'booked'
      when a.npend > 0 then 'pending'
      else 'blocked' end,
    case
      when a.s_ts <= now_ist then 'Past'
      when public._in_coaching(p_sport, a.s_ts, a.e_ts) then 'Coaching – Unavailable'
      when tourney then 'Unavailable – Tournament Day'
      when a.nfree > 0 then 'Available'
      when a.nblk > 0 and a.nconf = 0 and a.npend = 0 then 'Unavailable – ' || coalesce((
          select case b.kind when 'tournament' then 'Tournament' when 'maintenance' then 'Maintenance' when 'event' then 'Special Event'
                              when 'private_match' then 'Private Match' else 'Blocked' end
            from public.blocked_slots b where (b.sport is null or b.sport = p_sport) and tsrange(b.start_ts, b.end_ts) && tsrange(a.s_ts, a.e_ts) limit 1), 'Blocked')
      when a.nconf > 0 then 'Booked'
      when a.npend > 0 then 'Pending confirmation'
      else 'Unavailable' end,
    a.nfree,
    public._price(p_sport, v_size, a.s_ts, cfg.slot_minutes)
  from agg a order by a.s_ts;
end $$;

create or replace function public.get_day_slots(p_sport text, p_date date, p_size text default null)
returns table (slot_start time, slot_end time, state text, label text, free_courts int, price numeric)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_sport not in ('football', 'pickleball') or p_date is null then raise exception 'INVALID_INPUT'; end if;
  if p_size is not null and p_size not in ('7v7', '5v5') then raise exception 'INVALID_INPUT'; end if;
  perform public.release_expired_holds();
  return query select * from public._day_slots(p_sport, p_date, p_size);
end $$;

-- ---------- creating bookings: pick a free court of the requested size, price from the table ----------
drop function if exists public._create_booking(text, date, time, int, text, text, text, int, text, text, text, text, boolean, boolean);
create or replace function public._create_booking(
  p_sport text, p_date date, p_start time, p_slots int,
  p_name text, p_phone text, p_email text, p_players int, p_requests text,
  p_promo text, p_idem text, p_by text, p_confirm boolean, p_mark_paid boolean, p_size text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.court_settings; q jsonb; v_phone text; cid uuid; c record; b public.bookings; placed boolean := false;
  last_err text := 'NO_COURT'; st timestamp; en timestamp; total numeric; existing public.bookings; is_free boolean; v_size text;
begin
  perform public.release_expired_holds();
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then raise exception 'INVALID_SPORT'; end if;
  if p_size is not null and (p_sport <> 'football' or p_size not in ('7v7', '5v5')) then raise exception 'INVALID_SIZE'; end if;
  v_size := coalesce(p_size, public._default_size(p_sport));

  if p_idem is not null then
    select * into existing from public.bookings where idempotency_key = p_idem;
    if found then return public._booking_json(existing.id); end if;
  end if;

  if p_name is null or length(trim(p_name)) < 2 or length(p_name) > 80 then raise exception 'INVALID_NAME'; end if;
  v_phone := public.norm_phone(p_phone);
  if v_phone is null then raise exception 'INVALID_PHONE'; end if;
  if p_email is not null and length(trim(p_email)) > 0 and p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL'; end if;
  if p_players is null or p_players < 1 or p_players > 60 then raise exception 'INVALID_PLAYERS'; end if;
  if p_slots is null or p_slots < 1 then raise exception 'INVALID_DURATION'; end if;
  if p_requests is not null and length(p_requests) > 500 then raise exception 'INVALID_INPUT'; end if;

  st := p_date + p_start;
  en := st + (p_slots * cfg.slot_minutes) * interval '1 minute';
  q := public.get_quote2(p_sport, v_size, p_date, p_start, p_slots, p_promo);
  total := (q->>'total')::numeric;
  is_free := total = 0;

  insert into public.customers (name, phone, email) values (trim(p_name), v_phone, nullif(trim(coalesce(p_email, '')), ''))
  on conflict (phone) do update set name = excluded.name, email = coalesce(excluded.email, public.customers.email)
  returning id into cid;

  for c in select id from public.courts where sport = p_sport and is_active and size is not distinct from v_size
            order by sort_order, created_at loop
    begin
      insert into public.bookings (court_id, customer_id, sport, start_ts, end_ts, players, special_requests,
        rate_per_hour, discount_amount, promo_code, offer_label, amount, status, payment_status, hold_expires_at, paid_at, idempotency_key, created_by)
      values (c.id, cid, p_sport, st, en, p_players, nullif(trim(coalesce(p_requests, '')), ''),
        (q->>'rate_per_hour')::numeric, (q->>'discount')::numeric,
        case when (q->>'promo_applied')::boolean then upper(trim(p_promo)) end,
        case when q->>'offer_label' is not null then (q->>'offer_label') || ' ' || (q->>'offer_percent') || '%' end, total,
        case when is_free or p_confirm then 'confirmed' else 'pending' end,
        case when is_free then 'not_required' when p_mark_paid then 'paid' else 'unpaid' end,
        case when is_free or p_confirm then null else now() + cfg.hold_minutes * interval '1 minute' end,
        case when p_mark_paid and not is_free then now() end, p_idem, p_by)
      returning * into b;
      placed := true; exit;
    exception
      when exclusion_violation then last_err := 'SLOT_TAKEN';
      when others then
        if sqlerrm like 'SLOT_BLOCKED%' then last_err := sqlerrm; else raise; end if;
    end;
  end loop;
  if not placed then raise exception '%', last_err; end if;
  return public._booking_json(b.id);
end $$;
revoke all on function public._create_booking(text, date, time, int, text, text, text, int, text, text, text, text, boolean, boolean, text) from public, anon, authenticated;

-- ---------- booking JSON: size, subtotal and offer ----------
create or replace function public._booking_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', b.id, 'ref', b.ref, 'sport', b.sport, 'game', b.game, 'size', b.size, 'court', c.name, 'status', b.status, 'payment_status', b.payment_status,
    'date', b.start_ts::date, 'start_time', to_char(b.start_ts, 'HH24:MI'), 'end_time', to_char(b.end_ts, 'HH24:MI'),
    'duration_minutes', b.duration_minutes, 'players', b.players, 'special_requests', b.special_requests,
    'rate_per_hour', b.rate_per_hour, 'discount', b.discount_amount, 'promo_code', b.promo_code, 'offer_label', b.offer_label,
    'subtotal', b.amount + b.discount_amount, 'amount', b.amount,
    'advance_amount', b.advance_amount, 'amount_paid', b.amount_paid, 'balance_due', greatest(b.amount - b.amount_paid, 0),
    'payment_method', (select t.method from public.payment_transactions t where t.booking_id = b.id and t.status = 'paid' order by t.created_at desc limit 1),
    'payment_provider', (select t.provider from public.payment_transactions t where t.booking_id = b.id and t.status = 'paid' order by t.created_at desc limit 1),
    'customer_name', cu.name, 'customer_phone', cu.phone, 'customer_email', cu.email,
    'hold_expires_at', b.hold_expires_at, 'seconds_left', case when b.status = 'pending' and b.hold_expires_at is not null
        then greatest(0, extract(epoch from (b.hold_expires_at - now()))::int) end,
    'created_at', b.created_at, 'paid_at', b.paid_at, 'balance_paid_at', b.balance_paid_at,
    'cancelled_at', b.cancelled_at, 'cancel_reason', b.cancel_reason)
  from public.bookings b join public.courts c on c.id = b.court_id join public.customers cu on cu.id = b.customer_id
  where b.id = p_id
$$;

-- ---------- customer booking with a court size ----------
drop function if exists public.customer_create_booking(text, text, date, time, int, int, text, text);
create or replace function public.customer_create_booking(
  p_sport text, p_game text, p_date date, p_start time, p_slots int, p_players int, p_requests text, p_idem text, p_size text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); cu public.customers; j jsonb; active int; pct int; bid uuid;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_sport not in ('football', 'pickleball') then raise exception 'INVALID_SPORT'; end if;
  if not ((p_sport = 'football' and p_game in ('football', 'cricket')) or (p_sport = 'pickleball' and p_game = 'pickleball')) then
    raise exception 'INVALID_SPORT';
  end if;
  select * into cu from public.customers where user_id = uid;
  if not found then raise exception 'PROFILE_REQUIRED'; end if;
  perform public.release_expired_holds();
  select count(*) into active from public.bookings
   where customer_id = cu.id and status in ('pending', 'confirmed') and end_ts > public.ist_now();
  if active >= 5 then raise exception 'TOO_MANY_BOOKINGS'; end if;
  select advance_percent into pct from public.court_settings where sport = p_sport;
  j := public._create_booking(p_sport, p_date, p_start, p_slots, cu.name, cu.phone, cu.email, p_players, p_requests, null,
                              case when p_idem is null then null else uid::text || ':' || p_idem end, 'customer',
                              coalesce(pct, 0) = 0, false, p_size);
  bid := (j->>'id')::uuid;
  update public.bookings set game = p_game,
         advance_amount = case when amount = 0 then 0 else least(amount, ceil(amount * coalesce(pct, 0) / 100.0)) end
   where id = bid and status in ('pending', 'confirmed') and amount_paid = 0;
  return public._booking_json(bid);
end $$;

-- ---------- admin manual booking with a court size ----------
drop function if exists public.admin_create_booking_game(text, text, date, time, int, text, text, text, int, text, boolean);
create or replace function public.admin_create_booking_game(
  p_sport text, p_game text, p_date date, p_start time, p_slots int, p_name text, p_phone text, p_email text,
  p_players int, p_requests text, p_mark_paid boolean, p_size text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if not ((p_sport = 'football' and p_game in ('football', 'cricket')) or (p_sport = 'pickleball' and p_game = 'pickleball')) then
    raise exception 'INVALID_SPORT';
  end if;
  j := public._create_booking(p_sport, p_date, p_start, p_slots, p_name, p_phone, p_email, p_players, p_requests, null, null, 'admin', true, p_mark_paid, p_size);
  update public.bookings set game = p_game,
         amount_paid = case when payment_status = 'paid' then amount else 0 end,
         balance_paid_at = case when payment_status = 'paid' then now() end
   where id = (j->>'id')::uuid;
  j := public._booking_json((j->>'id')::uuid);
  perform public._audit('booking.create', 'booking', j->>'ref', j);
  return j;
end $$;

-- ---------- public config: sizes, price table and the running offer ----------
create or replace function public.get_public_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(cs.sport, jsonb_build_object(
    'open_time', to_char(cs.open_time, 'HH24:MI'), 'close_time', to_char(cs.close_time, 'HH24:MI'),
    'slot_minutes', cs.slot_minutes, 'min_slots', cs.min_slots, 'max_slots', cs.max_slots,
    'advance_days', cs.advance_days, 'hold_minutes', cs.hold_minutes,
    'cancel_cutoff_hours', cs.cancel_cutoff_hours, 'refund_percent', cs.refund_percent,
    'coaching', case when cs.coaching_enabled then jsonb_build_object('start', to_char(cs.coaching_start, 'HH24:MI'), 'end', to_char(cs.coaching_end, 'HH24:MI')) end,
    'coaching_windows', coalesce((select jsonb_agg(jsonb_build_object('weekday', w.weekday, 'start', to_char(w.start_time, 'HH24:MI'), 'end', to_char(w.end_time, 'HH24:MI'), 'label', w.label) order by w.weekday, w.start_time)
                                    from public.coaching_windows w where w.sport = cs.sport), '[]'::jsonb),
    'terms', cs.terms,
    'court_name', (select c.name from public.courts c where c.sport = cs.sport and c.is_active order by c.sort_order limit 1),
    'courts', (select count(*) from public.courts c where c.sport = cs.sport and c.is_active),
    'sizes', (select jsonb_agg(jsonb_build_object('size', z.size, 'courts', z.n) order by z.size desc)
                from (select c.size, count(*) as n from public.courts c where c.sport = cs.sport and c.is_active and c.size is not null group by c.size) z),
    'prices', coalesce((select jsonb_agg(jsonb_build_object('size', r.size, 'day_type', r.day_type, 'from', to_char(r.from_time, 'HH24:MI'),
                         'to', to_char(r.to_time, 'HH24:MI'), 'price_60', r.price_60, 'price_30', r.price_30) order by r.sort_order, r.created_at)
                         from public.price_rules r where r.sport = cs.sport), '[]'::jsonb),
    'offer', (select jsonb_build_object('label', o.label, 'percent_off', o.percent_off, 'starts_on', o.starts_on, 'ends_on', o.ends_on)
                from public.offers o where o.is_active and (o.sport is null or o.sport = cs.sport) and o.ends_on >= public.ist_now()::date
               order by o.starts_on, o.percent_off desc limit 1),
    'base_rate', coalesce((select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'base' and p.is_active), 0),
    'weekend_rate', (select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'weekend' and p.is_active),
    'advance_percent', cs.advance_percent,
    'payment_mode', (select pc.mode from public.payment_config pc where pc.id = 1)
  )), '{}'::jsonb) from public.court_settings cs
$$;

-- ---------- terms: prices ----------
update public.court_settings set
  terms = E'1. Full turf (7v7): ₹2,000 per hour on weekdays, ₹2,400 on weekends. Half turf (5v5): ₹1,000 per hour on weekdays, ₹1,200 on weekends.\n2. Pay 40% of the booking amount online as an advance to confirm your slot. The remaining 60% is paid at the venue before you start playing.\n3. Your slot is held for 10 minutes while you pay the advance.\n4. Minimum booking is 1 hour (football or cricket).\n5. The turf is reserved for coaching Monday to Saturday 4:30–6:00 PM and Sunday 5:00–6:00 PM.\n6. To cancel a booking with an advance paid, please call Marina FC at least 24 hours before the start time.\n7. Please arrive 10 minutes early. Time lost by late arrival is not extended.\n8. Marina FC may cancel for weather, maintenance or tournaments.'
  where sport = 'football' and terms like '1. Pay 40%%';
update public.court_settings set
  terms = E'1. Weekdays 6 AM–5 PM: ₹400 for 30 minutes, ₹500 per hour. Weekdays 5 PM–6 AM and weekends: ₹400 for 30 minutes, ₹600 per hour.\n2. Pay 40% online as an advance to confirm; the rest is paid at the venue before play.\n3. Minimum booking is 30 minutes.\n4. Please cancel from My bookings at least 2 hours ahead if you cannot attend, so others can play.\n5. Repeated no-shows may lead to booking restrictions.'
  where sport = 'pickleball' and terms like '1. Paid sessions need a 40%%';
-- pickleball is no longer free: the old flat rate is replaced by the price table
update public.pricing_settings set amount = 600 where sport = 'pickleball' and kind = 'base' and amount = 0;

-- ---------- security ----------
revoke all on function public._price_rule(text, text, timestamp) from public, anon, authenticated;
revoke all on function public._price(text, text, timestamp, int) from public, anon, authenticated;
revoke all on function public._offer(text, date) from public, anon, authenticated;
revoke all on function public.get_quote2(text, text, date, time, int, text) from public, anon, authenticated;
revoke all on function public._day_slots(text, date, text) from public, anon, authenticated;
revoke all on function public.get_price(text, text, date, time, int) from public;
grant execute on function public.get_price(text, text, date, time, int) to anon, authenticated;
revoke all on function public.get_day_slots(text, date, text) from public;
grant execute on function public.get_day_slots(text, date, text) to anon, authenticated;
revoke all on function public.customer_create_booking(text, text, date, time, int, int, text, text, text) from public, anon;
grant execute on function public.customer_create_booking(text, text, date, time, int, int, text, text, text) to authenticated;
revoke all on function public.admin_create_booking_game(text, text, date, time, int, text, text, text, int, text, boolean, text) from public, anon;
grant execute on function public.admin_create_booking_game(text, text, date, time, int, text, text, text, int, text, boolean, text) to authenticated;
revoke all on function public._booking_json(uuid) from public, anon, authenticated;
revoke all on function public.get_public_config() from public;
grant execute on function public.get_public_config() to anon, authenticated;


-- ================= 009_half_turf_blocks.sql =================
-- =====================================================================================
-- 009: blocking one half of the turf (e.g. a slot sold on TurfTown) must also clash with
-- an existing full-turf (7v7) booking at that time, because the 7v7 uses both halves.
-- =====================================================================================
create or replace function public.blocked_slots_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare refs text;
begin
  select string_agg(b.ref, ', ') into refs from public.bookings b
   where b.status in ('pending', 'confirmed') and (new.sport is null or b.sport = new.sport)
     and public._block_hits(new.court_id, b.court_id)
     and tsrange(b.start_ts, b.end_ts) && tsrange(new.start_ts, new.end_ts);
  if refs is not null then raise exception 'BLOCK_CONFLICT: existing bookings %', refs; end if;
  return new;
end $$;


-- ================= 010_academy_coaching_hours.sql =================
-- 010: turf coaching blocks follow the academy timetable (user's choice, 21 Dec 2026).
--   Mon, Wed, Fri: 4:30 PM to 7:30 PM (Foundation 4:30–6:30, then older age groups 6:30–7:30)
--   Tue, Thu, Sat, Sun: 6:30 PM to 7:30 PM
-- Bookings that already exist inside the new hours are KEPT (honoured); only new bookings are blocked.
-- The last query lists any such bookings so the team can move or cancel them in Admin if needed.
begin;
alter table public.coaching_windows disable trigger trg_coaching_guard;
delete from public.coaching_windows where sport = 'football';
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '16:30', '19:30', 'Academy coaching' from unnest(array[1, 3, 5]) d;
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '18:30', '19:30', 'Academy coaching' from unnest(array[0, 2, 4, 6]) d;
alter table public.coaching_windows enable trigger trg_coaching_guard;
commit;

-- Existing future bookings that fall inside academy coaching time (kept as they are):
select b.ref, b.start_ts::date as day, to_char(b.start_ts, 'HH12:MI AM') as starts, to_char(b.end_ts, 'HH12:MI AM') as ends, b.status
  from public.bookings b
  join public.coaching_windows w on w.sport = b.sport and w.weekday = extract(dow from b.start_ts::date)
 where b.status in ('pending', 'confirmed') and b.start_ts > public.ist_now()
   and tsrange(b.start_ts, b.end_ts) && tsrange(b.start_ts::date + w.start_time, b.start_ts::date + w.end_time)
 order by b.start_ts;


-- ================= 011_customer_reschedule.sql =================
-- 011: customers reschedule their own paid bookings (user's rules, 22 Dec 2026)
--   * up to 30 minutes before the booking starts, into any free slot of the same length
--   * the new date can be at most 4 days after the ORIGINAL booking date
--   * 2 reschedules in total; the 2nd is the FINAL one and needs the customer's OK:
--     after a final reschedule, a no-show forfeits the 40% advance (no refund)
--   * price follows the new slot: more → the difference is added to the balance at the venue;
--     less → the balance at the venue goes down
-- Safe to run more than once.

alter table public.court_settings add column if not exists reschedule_cutoff_minutes int not null default 30;
alter table public.court_settings add column if not exists reschedule_window_days    int not null default 4;
alter table public.court_settings add column if not exists max_reschedules           int not null default 2;

alter table public.bookings add column if not exists reschedule_count   int not null default 0;
alter table public.bookings add column if not exists original_start_ts  timestamp;
alter table public.bookings add column if not exists advance_forfeit    boolean not null default false;
alter table public.bookings add column if not exists last_rescheduled_at timestamptz;

-- reschedule facts for one booking (used by the JSON below and by the function)
create or replace function public._reschedule_info(b public.bookings) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cfg public.court_settings; deadline timestamp; latest date; left_ int; can boolean; why text;
begin
  select * into cfg from public.court_settings where sport = b.sport;
  deadline := b.start_ts - cfg.reschedule_cutoff_minutes * interval '1 minute';
  latest   := coalesce(b.original_start_ts, b.start_ts)::date + cfg.reschedule_window_days;
  left_    := greatest(cfg.max_reschedules - b.reschedule_count, 0);
  why := case
    when b.status <> 'confirmed' then 'NOT_CONFIRMED'
    when b.amount > 0 and b.amount_paid <= 0 then 'NOT_PAID'
    when left_ = 0 then 'RESCHEDULE_LIMIT'
    when public.ist_now() > deadline then 'RESCHEDULE_TOO_LATE'
    when latest < public.ist_now()::date then 'RESCHEDULE_WINDOW_OVER'
  end;
  can := why is null;
  return jsonb_build_object('reschedules_used', b.reschedule_count, 'reschedules_left', left_,
    'can_reschedule', can, 'reschedule_block', why, 'next_is_final', can and left_ = 1,
    'reschedule_deadline', to_char(deadline, 'YYYY-MM-DD"T"HH24:MI'), 'reschedule_latest_date', latest,
    'original_date', coalesce(b.original_start_ts, b.start_ts)::date, 'advance_forfeit', b.advance_forfeit,
    'reschedule_cutoff_minutes', cfg.reschedule_cutoff_minutes, 'max_reschedules', cfg.max_reschedules);
end $$;
revoke all on function public._reschedule_info(public.bookings) from public, anon, authenticated;

-- booking JSON = the 008 shape + reschedule facts
create or replace function public._booking_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', b.id, 'ref', b.ref, 'sport', b.sport, 'game', b.game, 'size', b.size, 'court', c.name, 'status', b.status, 'payment_status', b.payment_status,
    'date', b.start_ts::date, 'start_time', to_char(b.start_ts, 'HH24:MI'), 'end_time', to_char(b.end_ts, 'HH24:MI'),
    'duration_minutes', b.duration_minutes, 'players', b.players, 'special_requests', b.special_requests,
    'rate_per_hour', b.rate_per_hour, 'discount', b.discount_amount, 'promo_code', b.promo_code, 'offer_label', b.offer_label,
    'subtotal', b.amount + b.discount_amount, 'amount', b.amount,
    'advance_amount', b.advance_amount, 'amount_paid', b.amount_paid, 'balance_due', greatest(b.amount - b.amount_paid, 0),
    'payment_method', (select t.method from public.payment_transactions t where t.booking_id = b.id and t.status = 'paid' order by t.created_at desc limit 1),
    'payment_provider', (select t.provider from public.payment_transactions t where t.booking_id = b.id and t.status = 'paid' order by t.created_at desc limit 1),
    'customer_name', cu.name, 'customer_phone', cu.phone, 'customer_email', cu.email,
    'hold_expires_at', b.hold_expires_at, 'seconds_left', case when b.status = 'pending' and b.hold_expires_at is not null
        then greatest(0, extract(epoch from (b.hold_expires_at - now()))::int) end,
    'created_at', b.created_at, 'paid_at', b.paid_at, 'balance_paid_at', b.balance_paid_at,
    'cancelled_at', b.cancelled_at, 'cancel_reason', b.cancel_reason,
    'last_rescheduled_at', b.last_rescheduled_at) || public._reschedule_info(b)
  from public.bookings b join public.courts c on c.id = b.court_id join public.customers cu on cu.id = b.customer_id
  where b.id = p_id
$$;

-- what moving a booking would cost (price of the new slot vs. the current one)
create or replace function public.customer_reschedule_quote(p_id uuid, p_date date, p_start time) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare b public.bookings; cfg public.court_settings; q jsonb; newtotal numeric;
begin
  select bk.* into b from public.bookings bk join public.customers cu on cu.id = bk.customer_id
   where bk.id = p_id and auth.uid() is not null and cu.user_id = auth.uid();
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into cfg from public.court_settings where sport = b.sport;
  q := public.get_quote2(b.sport, b.size, p_date, p_start, (b.duration_minutes / cfg.slot_minutes)::int, b.promo_code);
  newtotal := (q->>'total')::numeric;
  return jsonb_build_object('old_amount', b.amount, 'new_amount', newtotal, 'difference', newtotal - b.amount,
    'amount_paid', b.amount_paid, 'new_balance_due', greatest(newtotal - b.amount_paid, 0),
    'offer_label', q->>'offer_label', 'offer_percent', q->>'offer_percent');
end $$;

create or replace function public.customer_reschedule_booking(p_id uuid, p_date date, p_start time, p_accept_final boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; cfg public.court_settings; info jsonb; ns timestamp; ne timestamp; q jsonb; newtotal numeric;
        c record; placed boolean := false; last_err text := 'SLOT_TAKEN'; final_ boolean; old_start timestamp;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  perform public.release_expired_holds();
  select bk.* into b from public.bookings bk join public.customers cu on cu.id = bk.customer_id
   where bk.id = p_id and cu.user_id = auth.uid() for update of bk;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into cfg from public.court_settings where sport = b.sport;
  info := public._reschedule_info(b);
  if not (info->>'can_reschedule')::boolean then raise exception '%', info->>'reschedule_block'; end if;
  final_ := (info->>'next_is_final')::boolean;
  if final_ and not coalesce(p_accept_final, false) then raise exception 'FINAL_RESCHEDULE_CONFIRM'; end if;

  if p_date is null or p_start is null then raise exception 'INVALID_INPUT'; end if;
  if p_date > (info->>'reschedule_latest_date')::date then raise exception 'RESCHEDULE_OUT_OF_WINDOW'; end if;
  ns := p_date + p_start; ne := ns + (b.end_ts - b.start_ts);
  if ns = b.start_ts then raise exception 'RESCHEDULE_SAME_SLOT'; end if;
  if ns < public.ist_now() + cfg.reschedule_cutoff_minutes * interval '1 minute' then raise exception 'RESCHEDULE_TOO_SOON'; end if;

  q := public.get_quote2(b.sport, b.size, p_date, p_start, (b.duration_minutes / cfg.slot_minutes)::int, b.promo_code);
  newtotal := (q->>'total')::numeric;
  old_start := b.start_ts;

  -- same court first, then any other court of the same size (e.g. the other 5v5 half)
  for c in select id from public.courts where sport = b.sport and is_active and size is not distinct from b.size
            order by (id = b.court_id) desc, sort_order, created_at loop
    begin
      update public.bookings set
        court_id = c.id, start_ts = ns, end_ts = ne,
        original_start_ts = coalesce(original_start_ts, old_start),
        reschedule_count = reschedule_count + 1, last_rescheduled_at = now(),
        advance_forfeit = advance_forfeit or final_,
        rate_per_hour = (q->>'rate_per_hour')::numeric, discount_amount = (q->>'discount')::numeric,
        offer_label = case when q->>'offer_label' is not null then (q->>'offer_label') || ' ' || (q->>'offer_percent') || '%' end,
        amount = newtotal,
        payment_status = case when newtotal = 0 then payment_status
                              when amount_paid >= newtotal then 'paid'
                              when amount_paid > 0 then 'advance_paid' else payment_status end
      where id = p_id;
      placed := true; exit;
    exception
      when exclusion_violation then last_err := 'SLOT_TAKEN';
      when others then
        if sqlerrm like 'SLOT_BLOCKED%' or sqlerrm like 'COACHING%' or sqlerrm in ('PAST_SLOT', 'TOO_FAR_AHEAD', 'OUTSIDE_HOURS', 'COURT_UNAVAILABLE', 'TOURNAMENT_DAY', 'INVALID_RANGE')
        then last_err := sqlerrm; else raise; end if;
    end;
  end loop;
  if not placed then raise exception '%', last_err; end if;

  perform public._audit('booking.customer_reschedule', 'booking', b.ref,
    jsonb_build_object('from', old_start, 'to', ns, 'count', b.reschedule_count + 1, 'final', final_, 'old_amount', b.amount, 'new_amount', newtotal));
  return public._booking_json(p_id);
end $$;

revoke all on function public.customer_reschedule_quote(uuid, date, time) from public, anon;
revoke all on function public.customer_reschedule_booking(uuid, date, time, boolean) from public, anon;
grant execute on function public.customer_reschedule_quote(uuid, date, time) to authenticated;
grant execute on function public.customer_reschedule_booking(uuid, date, time, boolean) to authenticated;

-- booking terms mention the reschedule rules
update public.court_settings set terms = terms || E'\n• Reschedule: you can move a paid booking yourself from My bookings up to 30 minutes before it starts, to a free slot within 4 days of the original date. 2 reschedules allowed; the second is final. If you don''t come after a final reschedule, the 40% advance is not refunded. If the new slot costs more, the difference is paid at the venue; if it costs less, the venue balance goes down.'
 where terms not like '%Reschedule:%';


-- ================= 012_academy_admin.sql =================
-- 012: academy side of the admin portal (and the data the parent portal will read)
--   students + their parents' emails, photos and progress documents (private files),
--   monthly fee invoices, news & offers for the website / parent portal, invoice settings,
--   and "no-show" marking for bookings.
-- Parents never get admin rights: a parent sees only rows linked to a child whose guardian email
-- equals the email they log in with. Safe to run more than once.

-- ---------- helpers ----------
create or replace function public._my_email() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select lower(email) from auth.users where id = auth.uid()
$$;

-- ---------- programmes (fees editable in admin) ----------
create table if not exists public.academy_programs (
  id          text primary key,
  name        text not null,
  ages        text,
  monthly_fee numeric(10,2) not null default 0 check (monthly_fee >= 0),
  sort_order  int not null default 0,
  is_active   boolean not null default true
);
insert into public.academy_programs (id, name, ages, sort_order) values
  ('foundation', 'Foundation Pathway', 'U-5 to U-8', 1),
  ('developmental', 'Developmental Pathway', 'U-9 to U-10', 2),
  ('advanced', 'Advanced Competitive Pathway', 'U-11 to U-14', 3),
  ('competitive', 'Competitive Pathway', '15 to 18 years', 4)
on conflict (id) do nothing;

-- ---------- students and guardians ----------
create table if not exists public.students (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 80),
  dob         date,
  gender      text,
  program_id  text references public.academy_programs (id),
  batch       text,
  time_slot   text,
  monthly_fee numeric(10,2) check (monthly_fee is null or monthly_fee >= 0),   -- null = programme fee
  joined_on   date not null default (now() at time zone 'Asia/Kolkata')::date,
  status      text not null default 'active' check (status in ('active', 'paused', 'left')),
  medical     text,
  notes       text,
  created_at  timestamptz not null default now()
);
create table if not exists public.student_guardians (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  name       text,
  email      text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone      text,
  relation   text,
  created_at timestamptz not null default now(),
  unique (student_id, email)
);
create index if not exists student_guardians_email_idx on public.student_guardians (lower(email));
create or replace function public.guardian_email_lower() returns trigger language plpgsql as $$
begin new.email := lower(trim(new.email)); return new; end $$;
drop trigger if exists trg_guardian_email on public.student_guardians;
create trigger trg_guardian_email before insert or update on public.student_guardians for each row execute function public.guardian_email_lower();

create or replace function public.is_guardian_of(p_student uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.student_guardians g where g.student_id = p_student and g.email = public._my_email())
$$;

-- ---------- photos and documents (files live in the private "academy" storage bucket) ----------
create table if not exists public.media (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('photo', 'document')),
  title       text not null,
  description text,
  period      text,                     -- documents: e.g. "Oct – Dec 2026"
  taken_on    date,
  file_path   text not null unique,     -- path inside the "academy" bucket
  mime        text,
  size_bytes  bigint,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
create table if not exists public.media_students (
  media_id   uuid not null references public.media (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  primary key (media_id, student_id)
);

-- ---------- monthly fee invoices ----------
create sequence if not exists public.fee_invoice_seq;
create table if not exists public.fee_invoices (
  id              uuid primary key default gen_random_uuid(),
  number          text not null unique default ('MFC-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-' || lpad(nextval('public.fee_invoice_seq')::text, 5, '0')),
  student_id      uuid not null references public.students (id) on delete restrict,
  period_month    date not null,         -- first day of the month billed
  description     text not null,
  amount          numeric(10,2) not null check (amount >= 0),
  gst_percent     numeric(5,2) not null default 0,
  gst_amount      numeric(10,2) not null default 0,
  total           numeric(10,2) not null,
  due_date        date,
  status          text not null default 'unpaid' check (status in ('unpaid', 'paid', 'cancelled')),
  paid_at         timestamptz,
  paid_via        text check (paid_via is null or paid_via in ('cash', 'upi', 'card', 'bank', 'online')),
  payment_ref     text,
  zoho_invoice_no text,
  notes           text,
  created_at      timestamptz not null default now()
);
create unique index if not exists fee_invoices_one_per_month on public.fee_invoices (student_id, period_month) where status <> 'cancelled';

-- ---------- invoice / business details ----------
create table if not exists public.business_settings (
  id             int primary key default 1 check (id = 1),
  legal_name     text not null default 'Marina Football Club',
  address        text not null default 'Azhwancherry, Mugalivakkam, Chennai, Tamil Nadu',
  phone          text default '+91 91761 27400',
  email          text default 'support@marinafootballclub.com',
  gstin          text,
  gst_percent    numeric(5,2) not null default 0,
  fee_due_day    int not null default 5 check (fee_due_day between 1 and 28),
  invoice_footer text default 'Thank you for training with Marina FC.'
);
insert into public.business_settings (id) values (1) on conflict (id) do nothing;

-- ---------- news, tournaments and offers ----------
create table if not exists public.announcements (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  body         text,
  kind         text not null default 'news' check (kind in ('tournament', 'corporate', 'offer', 'event', 'news')),
  audience     text not null default 'both' check (audience in ('website', 'parents', 'both')),
  image_url    text,
  link_url     text,
  starts_on    date,
  ends_on      date,
  is_published boolean not null default true,
  pinned       boolean not null default false,
  created_at   timestamptz not null default now()
);

-- ---------- bookings: no-show ----------
alter table public.bookings add column if not exists no_show    boolean not null default false;
alter table public.bookings add column if not exists no_show_at timestamptz;

-- ---------- functions ----------
create or replace function public.admin_mark_no_show(p_id uuid, p_value boolean default true) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into b from public.bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status <> 'confirmed' then raise exception 'INVALID_STATE'; end if;
  update public.bookings set no_show = p_value, no_show_at = case when p_value then now() end where id = p_id;
  perform public._audit(case when p_value then 'booking.no_show' else 'booking.no_show_undo' end, 'booking', b.ref, null);
  return public._booking_json(p_id);
end $$;

-- create this month's (or any month's) fee invoices for every active student that doesn't have one yet
create or replace function public.admin_generate_fee_invoices(p_month date) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare bs public.business_settings; m date := date_trunc('month', p_month)::date; n int := 0; s record; amt numeric; gst numeric;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into bs from public.business_settings where id = 1;
  for s in select st.*, p.name as pname, p.monthly_fee as pfee from public.students st left join public.academy_programs p on p.id = st.program_id
            where st.status = 'active' and st.joined_on <= (m + interval '1 month - 1 day')::date
              and not exists (select 1 from public.fee_invoices f where f.student_id = st.id and f.period_month = m and f.status <> 'cancelled') loop
    amt := coalesce(s.monthly_fee, s.pfee, 0);
    continue when amt <= 0;
    gst := round(amt * bs.gst_percent / 100.0, 2);
    insert into public.fee_invoices (student_id, period_month, description, amount, gst_percent, gst_amount, total, due_date)
    values (s.id, m, coalesce(s.pname, 'Academy') || ' coaching fee – ' || to_char(m, 'FMMonth YYYY'), amt, bs.gst_percent, gst, amt + gst,
            m + (bs.fee_due_day - 1));
    n := n + 1;
  end loop;
  perform public._audit('fees.generate', 'fee_invoices', to_char(m, 'YYYY-MM'), jsonb_build_object('created', n));
  return n;
end $$;

create or replace function public.admin_mark_invoice_paid(p_id uuid, p_via text, p_ref text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.fee_invoices;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_via not in ('cash', 'upi', 'card', 'bank', 'online') then raise exception 'INVALID_INPUT'; end if;
  select * into f from public.fee_invoices where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
  update public.fee_invoices set status = 'paid', paid_at = now(), paid_via = p_via, payment_ref = nullif(trim(coalesce(p_ref, '')), '') where id = p_id;
  perform public._audit('fees.paid', 'fee_invoice', f.number, jsonb_build_object('via', p_via, 'total', f.total));
end $$;

-- public website: published news for the website
create or replace function public.get_announcements(p_audience text default 'website') returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body, 'kind', a.kind, 'image_url', a.image_url,
           'link_url', a.link_url, 'starts_on', a.starts_on, 'ends_on', a.ends_on, 'pinned', a.pinned)
         order by a.pinned desc, coalesce(a.starts_on, a.created_at::date) desc), '[]'::jsonb)
    from public.announcements a
   where a.is_published
     and (a.audience = 'both' or a.audience = case when p_audience = 'parents' and public._my_email() is not null then 'parents' else 'website' end)
     and (a.ends_on is null or a.ends_on >= (now() at time zone 'Asia/Kolkata')::date)
$$;

-- ---------- security ----------
alter table public.academy_programs  enable row level security;
alter table public.students          enable row level security;
alter table public.student_guardians enable row level security;
alter table public.media             enable row level security;
alter table public.media_students    enable row level security;
alter table public.fee_invoices      enable row level security;
alter table public.business_settings enable row level security;
alter table public.announcements     enable row level security;

revoke all on public.academy_programs, public.students, public.student_guardians, public.media, public.media_students,
              public.fee_invoices, public.business_settings, public.announcements from anon, authenticated;
grant select, insert, update, delete on public.academy_programs, public.students, public.student_guardians, public.media,
              public.media_students, public.fee_invoices, public.announcements to authenticated;
grant select, update on public.business_settings to authenticated;
grant usage on sequence public.fee_invoice_seq to authenticated;

do $$ declare t text; begin
  foreach t in array array['academy_programs', 'students', 'student_guardians', 'media', 'media_students', 'fee_invoices', 'announcements', 'business_settings'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
-- parents: read-only, own children only
drop policy if exists parent_read on public.students;
create policy parent_read on public.students for select to authenticated using (public.is_guardian_of(id));
drop policy if exists parent_read on public.student_guardians;
create policy parent_read on public.student_guardians for select to authenticated using (public.is_guardian_of(student_id));
drop policy if exists parent_read on public.media_students;
create policy parent_read on public.media_students for select to authenticated using (public.is_guardian_of(student_id));
drop policy if exists parent_read on public.media;
create policy parent_read on public.media for select to authenticated
  using (exists (select 1 from public.media_students ms where ms.media_id = id and public.is_guardian_of(ms.student_id)));
drop policy if exists parent_read on public.fee_invoices;
create policy parent_read on public.fee_invoices for select to authenticated using (public.is_guardian_of(student_id));
drop policy if exists parent_read on public.academy_programs;
create policy parent_read on public.academy_programs for select to authenticated using (true);
drop policy if exists parent_read on public.business_settings;
create policy parent_read on public.business_settings for select to authenticated using (true);

revoke all on function public._my_email() from public, anon;
revoke all on function public.is_guardian_of(uuid) from public, anon;
grant execute on function public._my_email(), public.is_guardian_of(uuid) to authenticated;
revoke all on function public.admin_mark_no_show(uuid, boolean), public.admin_generate_fee_invoices(date), public.admin_mark_invoice_paid(uuid, text, text) from public, anon;
grant execute on function public.admin_mark_no_show(uuid, boolean), public.admin_generate_fee_invoices(date), public.admin_mark_invoice_paid(uuid, text, text) to authenticated;
grant execute on function public.get_announcements(text) to anon, authenticated;

-- ---------- private file storage for photos and documents ----------
insert into storage.buckets (id, name, public) values ('academy', 'academy', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('news', 'news', true) on conflict (id) do nothing;
drop policy if exists academy_admin_all on storage.objects;
create policy academy_admin_all on storage.objects for all to authenticated
  using (bucket_id in ('academy', 'news') and public.is_admin()) with check (bucket_id in ('academy', 'news') and public.is_admin());
drop policy if exists academy_parent_read on storage.objects;
create policy academy_parent_read on storage.objects for select to authenticated
  using (bucket_id = 'academy' and exists (
    select 1 from public.media m join public.media_students ms on ms.media_id = m.id
     where m.file_path = storage.objects.name and public.is_guardian_of(ms.student_id)));

-- ---------- owner adds / removes admin logins (the person must have signed up on the site first) ----------
create or replace function public.owner_set_admin(p_email text, p_role text default 'staff') returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid; e text := lower(trim(p_email));
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  if p_role is null then
    if e = public._my_email() then raise exception 'CANNOT_REMOVE_SELF'; end if;
    delete from public.admin_users where lower(email) = e;
    perform public._audit('admin.remove', 'admin_users', e, null);
    return 'removed';
  end if;
  if p_role not in ('owner', 'staff') then raise exception 'INVALID_INPUT'; end if;
  select id into u from auth.users where lower(email) = e;
  if u is null then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.admin_users (user_id, email, role) values (u, e, p_role)
    on conflict (user_id) do update set role = excluded.role, email = excluded.email;
  perform public._audit('admin.set', 'admin_users', e, jsonb_build_object('role', p_role));
  return p_role;
end $$;
revoke all on function public.owner_set_admin(text, text) from public, anon;
grant execute on function public.owner_set_admin(text, text) to authenticated;


-- ================= 013_parent_portal.sql =================
-- 013: parent portal (22 Dec 2026)
--   * parents pay their child's monthly fee invoice online (DEMO checkout until Razorpay is connected: nothing is charged)
--   * a quick "am I a parent?" check for the portal
-- Run after 012. Safe to run again.

-- is the signed-in person a parent of at least one child? (used to decide what the portal shows)
create or replace function public.parent_status() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'email', public._my_email(),
    'children', (select count(*) from public.student_guardians g join public.students s on s.id = g.student_id
                  where g.email = public._my_email() and s.status <> 'left'),
    'name', (select g.name from public.student_guardians g where g.email = public._my_email() and g.name is not null limit 1))
$$;

-- parent pays a fee invoice (demo mode only; Razorpay replaces this in step 6)
create or replace function public.parent_demo_pay_invoice(p_id uuid, p_method text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.fee_invoices; mode text;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  select pc.mode into mode from public.payment_config pc where pc.id = 1;
  if mode is distinct from 'demo' then raise exception 'PAYMENT_MODE'; end if;
  if p_method not in ('upi', 'card', 'netbanking') then raise exception 'INVALID_INPUT'; end if;
  select * into f from public.fee_invoices where id = p_id for update;
  if not found or not public.is_guardian_of(f.student_id) then raise exception 'NOT_FOUND'; end if;
  if f.status = 'paid' then return to_jsonb(f); end if;          -- double tap
  if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
  update public.fee_invoices set status = 'paid', paid_at = now(), paid_via = 'online',
         payment_ref = 'DEMO-' || upper(p_method) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
   where id = p_id returning * into f;
  perform public._audit('fees.paid_online_demo', 'fee_invoices', f.number, jsonb_build_object('method', p_method, 'amount', f.total));
  return to_jsonb(f);
end $$;

revoke all on function public.parent_status(), public.parent_demo_pay_invoice(uuid, text) from public, anon;
grant execute on function public.parent_status(), public.parent_demo_pay_invoice(uuid, text) to authenticated;


-- ================= 014_batches_fees_reminders.sql =================
-- 014: academy batches, fees, automatic monthly invoices and fee reminders (user, 22 Dec 2026)
--   Weekday batch  Mon–Fri: U-8 & U-10 4:30–5:30 PM, U-12 & U-14 5:30–6:30 PM   ₹3,500 / month
--   Weekend batch  Sat–Sun: 5:00–6:00 PM (separate batch)                        ₹2,500 / month
--   No GST. Invoice raised on the 1st of every month, payable by the 10th.
--   Reminders to parents on the 5th, 7th and 10th (parent app now; email and WhatsApp when connected).
--   Turf coaching blocks follow the new class times: Mon–Fri 4:30–6:30 PM, Sat–Sun 5–6 PM.
-- Run after 013. Safe to run again.

-- ---------- settings ----------
alter table public.business_settings add column if not exists weekday_fee   numeric(10,2) not null default 3500;
alter table public.business_settings add column if not exists weekend_fee   numeric(10,2) not null default 2500;
alter table public.business_settings add column if not exists reminder_days int[] not null default '{5,7,10}';
alter table public.business_settings add column if not exists auto_invoice  boolean not null default true;
update public.business_settings set fee_due_day = 10, gst_percent = 0 where id = 1 and fee_due_day = 5;

-- ---------- which batch a student is in ----------
alter table public.students add column if not exists plan text not null default 'weekday';
-- a child is in ONE batch: weekday or weekend (user, 22 Dec 2026)
alter table public.students drop constraint if exists students_plan_check;
update public.students set plan = 'weekday' where plan not in ('weekday', 'weekend');
alter table public.students add constraint students_plan_check check (plan in ('weekday', 'weekend'));

create or replace function public.plan_label(p_plan text) returns text language sql immutable as $$
  select case p_plan when 'weekend' then 'Weekend batch (Sat–Sun)' else 'Weekday batch (Mon–Fri)' end
$$;

-- ---------- monthly invoices ----------
create table if not exists public.academy_month_runs (
  month   date primary key,
  created int not null default 0,
  ran_at  timestamptz not null default now(),
  ran_by  text
);

create or replace function public._generate_fee_invoices(m date) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare bs public.business_settings; n int := 0; s record; amt numeric; gst numeric;
begin
  m := date_trunc('month', m)::date;
  select * into bs from public.business_settings where id = 1;
  for s in select st.* from public.students st
            where st.status = 'active' and st.joined_on <= (m + interval '1 month - 1 day')::date
              and not exists (select 1 from public.fee_invoices f where f.student_id = st.id and f.period_month = m and f.status <> 'cancelled') loop
    amt := coalesce(s.monthly_fee, case s.plan when 'weekend' then bs.weekend_fee else bs.weekday_fee end, 0);
    continue when amt <= 0;
    gst := round(amt * bs.gst_percent / 100.0, 2);
    insert into public.fee_invoices (student_id, period_month, description, amount, gst_percent, gst_amount, total, due_date)
    values (s.id, m, 'Academy fee – ' || public.plan_label(s.plan) || ' – ' || to_char(m, 'FMMonth YYYY'), amt, bs.gst_percent, gst, amt + gst,
            m + (bs.fee_due_day - 1));
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.admin_generate_fee_invoices(p_month date) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  n := public._generate_fee_invoices(p_month);
  insert into public.academy_month_runs (month, created, ran_by) values (date_trunc('month', p_month)::date, n, 'admin')
    on conflict (month) do update set created = academy_month_runs.created + excluded.created, ran_at = now();
  perform public._audit('fees.generate', 'fee_invoices', to_char(p_month, 'YYYY-MM'), jsonb_build_object('created', n));
  return n;
end $$;

-- ---------- reminders ----------
create table if not exists public.fee_reminders (
  id         uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.fee_invoices (id) on delete cascade,
  remind_on  date not null,
  channel    text not null default 'app' check (channel in ('app', 'email', 'whatsapp')),
  status     text not null default 'sent' check (status in ('pending', 'sent', 'failed')),
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (invoice_id, remind_on, channel)
);
alter table public.fee_reminders enable row level security;
drop policy if exists admin_all on public.fee_reminders;
create policy admin_all on public.fee_reminders for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists parent_read on public.fee_reminders;
create policy parent_read on public.fee_reminders for select to authenticated
  using (exists (select 1 from public.fee_invoices f where f.id = invoice_id and public.is_guardian_of(f.student_id)));
alter table public.academy_month_runs enable row level security;
drop policy if exists admin_all on public.academy_month_runs;
create policy admin_all on public.academy_month_runs for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.fee_reminders, public.academy_month_runs from anon;
grant select, insert, update, delete on public.fee_reminders, public.academy_month_runs to authenticated;

/*
 * The daily academy job (idempotent; safe to call any number of times):
 *   1. on/after the 1st: raise this month's invoices once (if auto_invoice is on)
 *   2. on each reminder day (5th, 7th, 10th) that has arrived this month: one reminder per unpaid invoice
 * Runs from pg_cron when available, and also whenever the admin or a parent opens their portal,
 * so it works even without a scheduler.
 */
create or replace function public.academy_tick(p_today date default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare bs public.business_settings; d date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
        m date := date_trunc('month', d)::date; created int := 0; reminded int := 0; rd int; n int;
begin
  if p_today is not null and auth.uid() is not null and not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into bs from public.business_settings where id = 1;
  if bs.auto_invoice and not exists (select 1 from public.academy_month_runs r where r.month = m) then
    created := public._generate_fee_invoices(m);
    insert into public.academy_month_runs (month, created, ran_by) values (m, created, 'auto') on conflict (month) do nothing;
  end if;
  foreach rd in array bs.reminder_days loop
    continue when rd > extract(day from d);
    insert into public.fee_reminders (invoice_id, remind_on, channel)
    select f.id, m + (rd - 1), 'app' from public.fee_invoices f
     where f.status = 'unpaid' and f.period_month <= m and f.created_at::date <= m + (rd - 1)
    on conflict do nothing;
    get diagnostics n = row_count; reminded := reminded + n;
  end loop;
  return jsonb_build_object('invoices_created', created, 'reminders_added', reminded);
end $$;

-- parent: unread reminders for their unpaid fees, and mark them read
create or replace function public.parent_reminders() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'remind_on', r.remind_on, 'invoice_id', f.id, 'number', f.number, 'total', f.total,
                  'due_date', f.due_date, 'student', s.name, 'period_month', f.period_month) order by r.remind_on desc), '[]')
    from public.fee_reminders r join public.fee_invoices f on f.id = r.invoice_id join public.students s on s.id = f.student_id
   where r.channel = 'app' and r.read_at is null and f.status = 'unpaid' and public.is_guardian_of(f.student_id)
$$;
create or replace function public.parent_dismiss_reminders() returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.fee_reminders r set read_at = now()
    from public.fee_invoices f where f.id = r.invoice_id and r.read_at is null and public.is_guardian_of(f.student_id)
$$;

revoke all on function public._generate_fee_invoices(date) from public, anon, authenticated;
revoke all on function public.academy_tick(date), public.parent_reminders(), public.parent_dismiss_reminders() from public, anon;
grant execute on function public.academy_tick(date), public.parent_reminders(), public.parent_dismiss_reminders() to authenticated;
grant execute on function public.plan_label(text) to anon, authenticated;

-- daily at 00:05 India time (18:35 UTC), only if pg_cron is enabled (Database > Extensions)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('marina-academy-daily', '35 18 * * *', $c$select public.academy_tick()$c$);
  end if;
end $$;

-- ---------- turf coaching blocks follow the new class times ----------
begin;
alter table public.coaching_windows disable trigger trg_coaching_guard;
delete from public.coaching_windows where sport = 'football';
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '16:30', '18:30', 'Academy coaching' from unnest(array[1, 2, 3, 4, 5]) d;
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '17:00', '18:00', 'Academy coaching' from unnest(array[0, 6]) d;
alter table public.coaching_windows enable trigger trg_coaching_guard;
commit;

-- Existing future bookings inside the new coaching time (kept as they are; move or cancel them in Admin if needed):
select b.ref, b.start_ts::date as day, to_char(b.start_ts, 'HH12:MI AM') as starts, to_char(b.end_ts, 'HH12:MI AM') as ends, b.status
  from public.bookings b
  join public.coaching_windows w on w.sport = b.sport and w.weekday = extract(dow from b.start_ts::date)
 where b.status in ('pending', 'confirmed') and b.start_ts > public.ist_now()
   and tsrange(b.start_ts, b.end_ts) && tsrange(b.start_ts::date + w.start_time, b.start_ts::date + w.end_time)
 order by b.start_ts;


-- ================= 015_leads.sql =================
-- 015: website academy registrations and enquiries are saved (user, 22 Dec 2026)
--   Anyone can send a form (no login). Only admins can read or change them.
--   The forms still open WhatsApp / email as before; this keeps a copy the team can track.
-- Run after 014. Safe to run again.

create table if not exists public.leads (
  id            uuid primary key default gen_random_uuid(),
  ref           text not null unique default ('L-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  kind          text not null check (kind in ('registration', 'enquiry')),
  status        text not null default 'new' check (status in ('new', 'contacted', 'trial', 'joined', 'closed')),
  name          text not null check (char_length(name) between 2 and 80),     -- player (registration) or the person asking (enquiry)
  parent_name   text,
  phone         text not null,
  whatsapp      text,
  email         text,
  subject       text,
  program       text,
  plan          text,                       -- preferred batch: weekday / weekend
  dob           date,
  gender        text,
  wants_trial   boolean not null default false,
  message       text,
  details       jsonb not null default '{}', -- every field of the form, as sent
  sent_via      text,
  notes         text,                       -- admin's notes
  student_id    uuid references public.students (id) on delete set null,
  contacted_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_status_idx on public.leads (status);

alter table public.leads enable row level security;
drop policy if exists admin_all on public.leads;
create policy admin_all on public.leads for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.leads from anon;
grant select, insert, update, delete on public.leads to authenticated;

-- public: send a registration or enquiry. Returns the reference number.
create or replace function public.submit_lead(p_kind text, p_data jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb := coalesce(p_data, '{}'); ph text; r text; nm text; pl text;
begin
  if p_kind not in ('registration', 'enquiry') then raise exception 'INVALID_INPUT'; end if;
  if coalesce(v->>'website', '') <> '' then return 'L-OK'; end if;                 -- honeypot field filled: a bot, quietly ignore
  if pg_column_size(v) > 8000 then raise exception 'INVALID_INPUT'; end if;
  nm := left(trim(coalesce(case p_kind when 'registration' then v->>'player' else v->>'name' end, '')), 80);
  ph := regexp_replace(coalesce(v->>'phone', ''), '[^0-9+]', '', 'g');
  if char_length(nm) < 2 then raise exception 'INVALID_NAME'; end if;
  if ph !~ '^(\+?91|0)?[6-9][0-9]{9}$' then raise exception 'INVALID_PHONE'; end if;
  if not public.check_rate_limit('lead:' || right(ph, 10), 5, 3600) or not public.check_rate_limit('lead:all', 300, 3600) then
    raise exception 'TOO_MANY_REQUESTS';
  end if;
  pl := case when coalesce(v->>'batch', '') ilike '%weekend%' then 'weekend' when coalesce(v->>'batch', '') ilike '%weekday%' then 'weekday' end;
  insert into public.leads (kind, name, parent_name, phone, whatsapp, email, subject, program, plan, dob, gender, wants_trial, message, details, sent_via)
  values (p_kind, nm, nullif(left(trim(coalesce(v->>'parent', '')), 80), ''), ph, nullif(left(regexp_replace(coalesce(v->>'whatsapp', ''), '[^0-9+]', '', 'g'), 15), ''),
          nullif(lower(left(trim(coalesce(v->>'email', '')), 120)), ''), nullif(left(coalesce(v->>'subject', ''), 80), ''), nullif(left(coalesce(v->>'program', ''), 80), ''),
          pl, case when coalesce(v->>'dob', '') ~ '^\d{4}-\d{2}-\d{2}$' then (v->>'dob')::date end, nullif(left(coalesce(v->>'gender', ''), 30), ''),
          coalesce(v->>'trial', '') in ('on', 'true', '1'), nullif(left(coalesce(v->>'message', v->>'notes', ''), 1000), ''),
          (select coalesce(jsonb_object_agg(key, left(value #>> '{}', 300)), '{}') from jsonb_each(v) where key <> 'website'),
          nullif(left(coalesce(v->>'via', ''), 20), ''))
  returning ref into r;
  return r;
end $$;
revoke all on function public.submit_lead(text, jsonb) from public;
grant execute on function public.submit_lead(text, jsonb) to anon, authenticated;

-- admin: a registration becomes a student (+ parent login if an email was given)
create or replace function public.admin_convert_lead(p_id uuid, p_plan text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.leads; sid uuid; prog text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into l from public.leads where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if l.student_id is not null then return l.student_id; end if;
  select id into prog from public.academy_programs where l.program is not null and l.program ilike name || '%' limit 1;
  insert into public.students (name, dob, gender, program_id, plan, joined_on, medical, notes)
  values (l.name, l.dob, case when l.gender in ('Boy', 'Girl') then l.gender end, coalesce(prog, 'foundation'),
          coalesce(nullif(p_plan, ''), l.plan, 'weekday'), (now() at time zone 'Asia/Kolkata')::date, nullif(l.details->>'medical', ''), null)
  returning id into sid;
  if l.email is not null then
    insert into public.student_guardians (student_id, name, email, phone, relation) values (sid, l.parent_name, l.email, coalesce(l.whatsapp, l.phone), 'Parent')
      on conflict do nothing;
  end if;
  update public.leads set student_id = sid, status = 'joined', updated_at = now() where id = p_id;
  perform public._audit('lead.joined', 'leads', l.ref, jsonb_build_object('student', sid));
  return sid;
end $$;
revoke all on function public.admin_convert_lead(uuid, text) from public, anon;
grant execute on function public.admin_convert_lead(uuid, text) to authenticated;


-- ================= 016_job_applications.sql =================
-- 016: coach job applications from the public website (user, 22 Dec 2026)
--   Anyone can apply with a short description and a CV (PDF / Word / image, max 5 MB).
--   CVs go to a PRIVATE storage bucket: visitors can upload but never list or open files; only admins can open them.
--   Applications show in Admin → Enquiries (type "Job applications").
-- Run after 015. Safe to run again.

-- ---------- applications live with the other website leads ----------
alter table public.leads drop constraint if exists leads_kind_check;
alter table public.leads add constraint leads_kind_check check (kind in ('registration', 'enquiry', 'job'));
alter table public.leads add column if not exists role        text;
alter table public.leads add column if not exists resume_path text;

-- ---------- private CV bucket ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880,
        array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- visitors may only ADD a file, under applications/<random id>/ (no reading, listing, replacing or deleting)
drop policy if exists resumes_public_upload on storage.objects;
create policy resumes_public_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'resumes' and name ~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$');
drop policy if exists resumes_admin on storage.objects;
create policy resumes_admin on storage.objects for all to authenticated
  using (bucket_id = 'resumes' and public.is_admin()) with check (bucket_id = 'resumes' and public.is_admin());

-- ---------- submit_lead: now also takes job applications ----------
create or replace function public.submit_lead(p_kind text, p_data jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb := coalesce(p_data, '{}'); ph text; r text; nm text; pl text; cv text;
begin
  if p_kind not in ('registration', 'enquiry', 'job') then raise exception 'INVALID_INPUT'; end if;
  if coalesce(v->>'website', '') <> '' then return 'L-OK'; end if;                 -- honeypot field filled: a bot, quietly ignore
  if pg_column_size(v) > 8000 then raise exception 'INVALID_INPUT'; end if;
  nm := left(trim(coalesce(case p_kind when 'registration' then v->>'player' else v->>'name' end, '')), 80);
  ph := regexp_replace(coalesce(v->>'phone', ''), '[^0-9+]', '', 'g');
  if char_length(nm) < 2 then raise exception 'INVALID_NAME'; end if;
  if ph !~ '^(\+?91|0)?[6-9][0-9]{9}$' then raise exception 'INVALID_PHONE'; end if;
  if p_kind = 'job' and (coalesce(v->>'email', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or trim(coalesce(v->>'role', '')) = '' or trim(coalesce(v->>'licence', '')) = ''
                         or coalesce(v->>'experience', '') !~ '^\d{1,2}$' or trim(coalesce(v->>'area', '')) = '') then
    raise exception 'MISSING_FIELDS';
  end if;
  cv := nullif(v->>'resume_path', '');
  if cv is not null and cv !~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$' then raise exception 'INVALID_INPUT'; end if;
  if not public.check_rate_limit('lead:' || right(ph, 10), 5, 3600) or not public.check_rate_limit('lead:all', 300, 3600) then
    raise exception 'TOO_MANY_REQUESTS';
  end if;
  pl := case when coalesce(v->>'batch', '') ilike '%weekend%' then 'weekend' when coalesce(v->>'batch', '') ilike '%weekday%' then 'weekday' end;
  insert into public.leads (kind, name, parent_name, phone, whatsapp, email, subject, program, plan, dob, gender, wants_trial, message, details, sent_via, role, resume_path)
  values (p_kind, nm, nullif(left(trim(coalesce(v->>'parent', '')), 80), ''), ph, nullif(left(regexp_replace(coalesce(v->>'whatsapp', ''), '[^0-9+]', '', 'g'), 15), ''),
          nullif(lower(left(trim(coalesce(v->>'email', '')), 120)), ''), nullif(left(coalesce(v->>'subject', ''), 80), ''), nullif(left(coalesce(v->>'program', ''), 80), ''),
          pl, case when coalesce(v->>'dob', '') ~ '^\d{4}-\d{2}-\d{2}$' then (v->>'dob')::date end, nullif(left(coalesce(v->>'gender', ''), 30), ''),
          coalesce(v->>'trial', '') in ('on', 'true', '1'), nullif(left(coalesce(v->>'message', v->>'about', v->>'notes', ''), 1500), ''),
          (select coalesce(jsonb_object_agg(key, left(value #>> '{}', 1500)), '{}') from jsonb_each(v) where key not in ('website', 'resume_path')),
          nullif(left(coalesce(v->>'via', ''), 20), ''), nullif(left(coalesce(v->>'role', ''), 60), ''), cv)
  returning ref into r;
  return r;
end $$;
revoke all on function public.submit_lead(text, jsonb) from public;
grant execute on function public.submit_lead(text, jsonb) to anon, authenticated;


-- ================= 017_razorpay.sql =================
-- 017: REAL ONLINE PAYMENTS WITH RAZORPAY (step 6, 22 Dec 2026)
--   Used for: the 40% turf booking advance, and academy fee invoices in the parent portal.
--   How it works (no extra server, no service-role key):
--     1. The website asks the database for a Razorpay order (pay_start). The database calls Razorpay itself
--        through the "http" extension, using the Key Secret kept ONLY in Supabase Vault.
--     2. The customer pays in Razorpay's own checkout window (cards / UPI never touch our site).
--     3. The website hands Razorpay's signed answer back (pay_verify). The database checks the signature with the
--        Key Secret; only a correct signature marks the booking / invoice as paid.
--     4. If the browser closes after paying, pay_reconcile asks Razorpay about open orders and records them.
--   Until the Key Secret is saved in Vault the site keeps using the demo checkout.
--
--   ONE-TIME SETUP (Supabase dashboard → SQL Editor), after running this file:
--     select vault.create_secret('<your Key Secret>', 'razorpay_key_secret');
--     select public._sync_pay_mode();
--   (Run it yourself; never paste the secret in chat, code or GitHub.)  To change it later:
--     select vault.update_secret((select id from vault.secrets where name = 'razorpay_key_secret'), '<new secret>');
-- Run after 016. Safe to run again.

do $$ begin create extension if not exists http with schema extensions; exception when others then raise notice 'http extension: %', sqlerrm; end $$;
do $$ begin create extension if not exists pgcrypto with schema extensions; exception when others then raise notice 'pgcrypto: %', sqlerrm; end $$;

-- ---------- settings: public Key ID (safe to publish; the secret is in Vault) ----------
alter table public.payment_config add column if not exists razorpay_key_id text;
update public.payment_config set razorpay_key_id = 'rzp_test_UEznXi8Y1Yz1oB' where id = 1 and razorpay_key_id is null;

-- ---------- transactions can now be for a booking OR a fee invoice ----------
alter table public.payment_transactions alter column booking_id drop not null;
alter table public.payment_transactions add column if not exists invoice_id uuid references public.fee_invoices (id) on delete cascade;
alter table public.payment_transactions add column if not exists user_id uuid;
create index if not exists payments_invoice_idx on public.payment_transactions (invoice_id);
do $$ begin
  alter table public.payment_transactions add constraint payment_tx_target check (num_nonnulls(booking_id, invoice_id) = 1);
exception when duplicate_object then null; end $$;

-- ---------- helpers (server only) ----------
create or replace function public._rzp_secret() returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = ''razorpay_key_secret'' order by created_at desc limit 1' into s;
  return nullif(trim(s), '');
end $$;
revoke all on function public._rzp_secret() from public, anon, authenticated;

-- 'razorpay' once the Key ID and the Key Secret are both in place, otherwise 'demo'
create or replace function public.payment_mode() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(pc.razorpay_key_id, '') ~ '^rzp_(test|live)_' and public._rzp_secret() is not null
               and to_regprocedure('extensions.http(extensions.http_request)') is not null then 'razorpay' else 'demo' end
    from public.payment_config pc where pc.id = 1
$$;
grant execute on function public.payment_mode() to anon, authenticated;
create or replace function public.payment_info() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('mode', public.payment_mode(), 'test', coalesce(pc.razorpay_key_id, '') like 'rzp_test_%') from public.payment_config pc where pc.id = 1
$$;
grant execute on function public.payment_info() to anon, authenticated;

-- call the Razorpay API (synchronous). Raises PAYMENT_GATEWAY on any failure.
create or replace function public._rzp_call(p_method text, p_path text, p_body jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare kid text := (select razorpay_key_id from public.payment_config where id = 1); sec text := public._rzp_secret(); r record;
begin
  if kid is null or sec is null then raise exception 'PAYMENT_GATEWAY: not set up'; end if;
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000'); exception when others then null; end;
  select * into r from extensions.http((p_method, 'https://api.razorpay.com/v1' || p_path,
      array[extensions.http_header('Authorization', 'Basic ' || replace(encode(convert_to(kid || ':' || sec, 'UTF8'), 'base64'), E'\n', ''))],
      'application/json', coalesce(p_body::text, ''))::extensions.http_request);
  if r.status not between 200 and 299 then
    raise exception 'PAYMENT_GATEWAY: % %', r.status, left(coalesce((r.content::jsonb) #>> '{error,description}', r.content, ''), 200);
  end if;
  return r.content::jsonb;
end $$;
revoke all on function public._rzp_call(text, text, jsonb) from public, anon, authenticated;

-- record a successful payment against its booking / invoice (idempotent)
create or replace function public._pay_apply(p_tx uuid, p_payment_id text, p_method text, p_signature text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.payment_transactions; b public.bookings; f public.fee_invoices; amt numeric;
begin
  select * into t from public.payment_transactions where id = p_tx for update;
  if t.status = 'paid' then return; end if;
  update public.payment_transactions set status = 'paid', provider_payment_id = p_payment_id, signature = coalesce(p_signature, signature),
         method = coalesce(p_method, method), updated_at = now() where id = p_tx;
  amt := t.amount_paise / 100.0;
  if t.booking_id is not null then
    select * into b from public.bookings where id = t.booking_id for update;
    if b.status = 'pending' or (b.status = 'confirmed' and b.amount_paid = 0) then
      update public.bookings set status = 'confirmed', hold_expires_at = null, paid_at = now(), amount_paid = amount_paid + amt,
             payment_status = case when amount_paid + amt >= amount then 'paid' else 'advance_paid' end where id = b.id;
      perform public._audit('booking.advance_paid', 'booking', b.ref, jsonb_build_object('amount', amt, 'payment', p_payment_id, 'method', p_method));
    else
      -- the hold ran out (or it was cancelled) before the money arrived: keep the money on record for a refund
      update public.bookings set payment_status = 'refund_due', amount_paid = amount_paid + amt where id = b.id;
      perform public._audit('booking.paid_after_expiry', 'booking', b.ref, jsonb_build_object('amount', amt, 'payment', p_payment_id));
    end if;
  else
    select * into f from public.fee_invoices where id = t.invoice_id for update;
    if f.status = 'unpaid' then
      update public.fee_invoices set status = 'paid', paid_at = now(), paid_via = 'online', payment_ref = p_payment_id where id = f.id;
      perform public._audit('fees.paid_online', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'payment', p_payment_id, 'method', p_method));
    else
      perform public._audit('fees.paid_twice', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'payment', p_payment_id));
    end if;
  end if;
end $$;
revoke all on function public._pay_apply(uuid, text, text, text) from public, anon, authenticated;

-- ---------- 1) start: create a Razorpay order for a booking advance or a fee invoice ----------
create or replace function public.pay_start(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); b public.bookings; cu public.customers; f public.fee_invoices; g public.student_guardians;
        amt numeric; rcpt text; descr text; nm text; em text; ph text; o jsonb; hold int;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if public.payment_mode() <> 'razorpay' then raise exception 'PAYMENT_MODE'; end if;
  if not public.check_rate_limit('pay:' || uid::text, 20, 3600) then raise exception 'TOO_MANY_REQUESTS'; end if;
  if p_kind = 'booking' then
    perform public.release_expired_holds();
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.status = 'confirmed' and b.amount_paid > 0 then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
    select * into cu from public.customers where id = b.customer_id;
    amt := b.advance_amount; rcpt := b.ref; descr := 'Advance for booking ' || b.ref; nm := cu.name; em := cu.email; ph := cu.phone;
    -- keep the slot while the customer is in Razorpay (max 15 minutes past the normal hold)
    select hold_minutes into hold from public.court_settings where sport = b.sport;
    update public.bookings set hold_expires_at = least(greatest(hold_expires_at, now() + interval '8 minutes'), b.created_at + make_interval(mins => coalesce(hold, 10) + 15))
     where id = b.id;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found or not public.is_guardian_of(f.student_id) then raise exception 'NOT_FOUND'; end if;
    if f.status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
    select sg.* into g from public.student_guardians sg where sg.student_id = f.student_id and sg.email = public._my_email() limit 1;
    amt := f.total; rcpt := f.number; descr := 'Academy fee ' || f.number; nm := g.name; em := g.email; ph := g.phone;
  else
    raise exception 'INVALID_INPUT';
  end if;
  if amt is null or amt < 1 then raise exception 'INVALID_STATE'; end if;
  perform public._sync_pay_mode();                                  -- demo checkout switches off from here on

  o := public._rzp_call('POST', '/orders', jsonb_build_object('amount', round(amt * 100)::bigint, 'currency', 'INR', 'receipt', left(rcpt, 40),
         'notes', jsonb_build_object('kind', p_kind, 'ref', rcpt)));
  insert into public.payment_transactions (booking_id, invoice_id, user_id, provider, provider_order_id, amount_paise, status, raw)
  values (case when p_kind = 'booking' then p_id end, case when p_kind = 'invoice' then p_id end, uid, 'razorpay', o ->> 'id', round(amt * 100)::bigint, 'created', o);
  return jsonb_build_object('key_id', (select razorpay_key_id from public.payment_config where id = 1), 'order_id', o ->> 'id',
    'amount', round(amt * 100)::bigint, 'currency', 'INR', 'description', descr,
    'prefill', jsonb_build_object('name', coalesce(nm, ''), 'email', coalesce(em, ''), 'contact', coalesce(ph, '')));
end $$;
revoke all on function public.pay_start(text, uuid) from public, anon;
grant execute on function public.pay_start(text, uuid) to authenticated;

-- ---------- 2) verify Razorpay's signed answer and mark paid ----------
create or replace function public.pay_verify(p_order_id text, p_payment_id text, p_signature text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare t public.payment_transactions; sec text := public._rzp_secret(); expected text; p jsonb; m text;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  if coalesce(p_order_id, '') !~ '^order_[A-Za-z0-9]{6,40}$' or coalesce(p_payment_id, '') !~ '^pay_[A-Za-z0-9]{6,40}$' or coalesce(p_signature, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'PAYMENT_INVALID';
  end if;
  select * into t from public.payment_transactions where provider = 'razorpay' and provider_order_id = p_order_id;
  if not found then raise exception 'PAYMENT_INVALID'; end if;
  expected := encode(extensions.hmac(convert_to(p_order_id || '|' || p_payment_id, 'UTF8'), convert_to(sec, 'UTF8'), 'sha256'), 'hex');
  if sec is null or expected <> lower(p_signature) then
    update public.payment_transactions set error = 'Signature mismatch', updated_at = now() where id = t.id and status <> 'paid';
    raise exception 'PAYMENT_INVALID';
  end if;
  begin p := public._rzp_call('GET', '/payments/' || p_payment_id); m := p ->> 'method'; exception when others then m := null; end;
  perform public._pay_apply(t.id, p_payment_id, m, lower(p_signature));
  return case when t.booking_id is not null then jsonb_build_object('kind', 'booking', 'booking', public._booking_json(t.booking_id))
              else jsonb_build_object('kind', 'invoice', 'invoice', (select to_jsonb(fi) from public.fee_invoices fi where fi.id = t.invoice_id)) end;
end $$;
revoke all on function public.pay_verify(text, text, text) from public, anon;
grant execute on function public.pay_verify(text, text, text) to authenticated;

-- ---------- 3) catch payments whose browser closed before step 2 ----------
-- customers / parents: their own open orders; admins and the scheduler: all open orders (last 3 days)
create or replace function public.pay_reconcile() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; ps jsonb; it jsonb; n int := 0; got boolean; uid uuid := auth.uid(); adm boolean := uid is null or public.is_admin();
begin
  if public.payment_mode() <> 'razorpay' then return 0; end if;
  for t in select * from public.payment_transactions
            where provider = 'razorpay' and status = 'created' and created_at > now() - interval '3 days'
              and created_at < now() - interval '20 seconds' and (adm or user_id = uid)
            order by created_at desc limit 15 loop
    got := false;
    begin
      ps := public._rzp_call('GET', '/orders/' || t.provider_order_id || '/payments');
      for it in select * from jsonb_array_elements(coalesce(ps -> 'items', '[]'::jsonb)) loop
        if it ->> 'status' = 'authorized' then
          it := public._rzp_call('POST', '/payments/' || (it ->> 'id') || '/capture', jsonb_build_object('amount', t.amount_paise, 'currency', 'INR'));
        end if;
        if it ->> 'status' = 'captured' then
          perform public._pay_apply(t.id, it ->> 'id', it ->> 'method', null); n := n + 1; got := true; exit;
        end if;
      end loop;
      if not got and t.created_at < now() - interval '1 day' then
        update public.payment_transactions set status = 'failed', error = 'Not paid', updated_at = now() where id = t.id;
      end if;
    exception when others then
      update public.payment_transactions set error = left(sqlerrm, 200), updated_at = now() where id = t.id;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.pay_reconcile() from public, anon;
grant execute on function public.pay_reconcile() to authenticated;

-- the website reads the payment mode from here too
create or replace function public.get_public_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(cs.sport, jsonb_build_object(
    'open_time', to_char(cs.open_time, 'HH24:MI'), 'close_time', to_char(cs.close_time, 'HH24:MI'),
    'slot_minutes', cs.slot_minutes, 'min_slots', cs.min_slots, 'max_slots', cs.max_slots,
    'advance_days', cs.advance_days, 'hold_minutes', cs.hold_minutes,
    'cancel_cutoff_hours', cs.cancel_cutoff_hours, 'refund_percent', cs.refund_percent,
    'coaching', case when cs.coaching_enabled then jsonb_build_object('start', to_char(cs.coaching_start, 'HH24:MI'), 'end', to_char(cs.coaching_end, 'HH24:MI')) end,
    'coaching_windows', coalesce((select jsonb_agg(jsonb_build_object('weekday', w.weekday, 'start', to_char(w.start_time, 'HH24:MI'), 'end', to_char(w.end_time, 'HH24:MI'), 'label', w.label) order by w.weekday, w.start_time)
                                    from public.coaching_windows w where w.sport = cs.sport), '[]'::jsonb),
    'terms', cs.terms,
    'court_name', (select c.name from public.courts c where c.sport = cs.sport and c.is_active order by c.sort_order limit 1),
    'courts', (select count(*) from public.courts c where c.sport = cs.sport and c.is_active),
    'sizes', (select jsonb_agg(jsonb_build_object('size', z.size, 'courts', z.n) order by z.size desc)
                from (select c.size, count(*) as n from public.courts c where c.sport = cs.sport and c.is_active and c.size is not null group by c.size) z),
    'prices', coalesce((select jsonb_agg(jsonb_build_object('size', r.size, 'day_type', r.day_type, 'from', to_char(r.from_time, 'HH24:MI'),
                         'to', to_char(r.to_time, 'HH24:MI'), 'price_60', r.price_60, 'price_30', r.price_30) order by r.sort_order, r.created_at)
                         from public.price_rules r where r.sport = cs.sport), '[]'::jsonb),
    'offer', (select jsonb_build_object('label', o.label, 'percent_off', o.percent_off, 'starts_on', o.starts_on, 'ends_on', o.ends_on)
                from public.offers o where o.is_active and (o.sport is null or o.sport = cs.sport) and o.ends_on >= public.ist_now()::date
               order by o.starts_on, o.percent_off desc limit 1),
    'base_rate', coalesce((select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'base' and p.is_active), 0),
    'weekend_rate', (select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'weekend' and p.is_active),
    'advance_percent', cs.advance_percent,
    'payment_mode', public.payment_mode()
  )), '{}'::jsonb) from public.court_settings cs
$$;

-- payment_config.mode follows payment_mode(); the demo RPCs refuse to run once it says 'razorpay'
create or replace function public._sync_pay_mode() returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin update public.payment_config set mode = public.payment_mode(), updated_at = now() where id = 1 and mode is distinct from public.payment_mode(); end $$;
revoke all on function public._sync_pay_mode() from public, anon, authenticated;

-- every 5 minutes: record payments whose browser closed, and keep payment_config.mode in step with Vault
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mfc-razorpay-reconcile';
    perform cron.schedule('mfc-razorpay-reconcile', '*/5 * * * *', 'select public._sync_pay_mode(); select public.pay_reconcile();');
  end if;
exception when others then raise notice 'pg_cron schedule skipped: %', sqlerrm;
end $$;
select public._sync_pay_mode();


-- ================= 018_no_gst_online_fee.sql =================
-- 018: NO GST on academy fees + online payment charge passed on to parents (user, 22 Dec 2026)
--   * Marina FC is not under GST: GST is switched off for fees (0%, no GSTIN on invoices).
--   * Our own extra charge on online fee payments is OFF (0%): NPCI does not allow passing UPI charges to customers.
--     The user chose Razorpay's own Convenience Fee model instead (switched on by Razorpay support, applied by
--     Razorpay only where allowed). Whatever Razorpay adds is recorded on the invoice / receipt as online_fee.
--     (online_fee_percent stays available in Settings but should stay 0.)
--   * Turf booking advances are unchanged (no extra charge).
-- Run after 017. Safe to run again.

update public.business_settings set gst_percent = 0, gstin = null where id = 1;
alter table public.business_settings add column if not exists online_fee_percent numeric(5,2) not null default 0
  check (online_fee_percent >= 0 and online_fee_percent < 10);
update public.business_settings set online_fee_percent = 0 where id = 1;
alter table public.fee_invoices add column if not exists online_fee numeric(10,2) not null default 0;

-- extra charge so that, after Razorpay's cut, the club gets the full amount
create or replace function public.online_fee_for(p_amount numeric) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(bs.online_fee_percent, 0) <= 0 or coalesce(p_amount, 0) <= 0 then 0
              else ceil(p_amount * bs.online_fee_percent / (100 - bs.online_fee_percent)) end
    from public.business_settings bs where bs.id = 1
$$;
grant execute on function public.online_fee_for(numeric) to anon, authenticated;

create or replace function public.payment_info() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('mode', public.payment_mode(), 'test', coalesce(pc.razorpay_key_id, '') like 'rzp_test_%',
                            'online_fee_percent', (select online_fee_percent from public.business_settings where id = 1))
    from public.payment_config pc where pc.id = 1
$$;
grant execute on function public.payment_info() to anon, authenticated;

create or replace function public._pay_apply(p_tx uuid, p_payment_id text, p_method text, p_signature text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.payment_transactions; b public.bookings; f public.fee_invoices; amt numeric;
begin
  select * into t from public.payment_transactions where id = p_tx for update;
  if t.status = 'paid' then return; end if;
  update public.payment_transactions set status = 'paid', provider_payment_id = p_payment_id, signature = coalesce(p_signature, signature),
         method = coalesce(p_method, method), updated_at = now() where id = p_tx;
  amt := t.amount_paise / 100.0;
  if t.booking_id is not null then
    select * into b from public.bookings where id = t.booking_id for update;
    if b.status = 'pending' or (b.status = 'confirmed' and b.amount_paid = 0) then
      update public.bookings set status = 'confirmed', hold_expires_at = null, paid_at = now(), amount_paid = amount_paid + amt,
             payment_status = case when amount_paid + amt >= amount then 'paid' else 'advance_paid' end where id = b.id;
      perform public._audit('booking.advance_paid', 'booking', b.ref, jsonb_build_object('amount', amt, 'payment', p_payment_id, 'method', p_method));
    else
      -- the hold ran out (or it was cancelled) before the money arrived: keep the money on record for a refund
      update public.bookings set payment_status = 'refund_due', amount_paid = amount_paid + amt where id = b.id;
      perform public._audit('booking.paid_after_expiry', 'booking', b.ref, jsonb_build_object('amount', amt, 'payment', p_payment_id));
    end if;
  else
    select * into f from public.fee_invoices where id = t.invoice_id for update;
    if f.status = 'unpaid' then
      update public.fee_invoices set status = 'paid', paid_at = now(), paid_via = 'online', payment_ref = p_payment_id, online_fee = greatest(amt - f.total, 0) where id = f.id;
      perform public._audit('fees.paid_online', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'payment', p_payment_id, 'method', p_method));
    else
      perform public._audit('fees.paid_twice', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'payment', p_payment_id));
    end if;
  end if;
end $$;
revoke all on function public._pay_apply(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.pay_start(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); b public.bookings; cu public.customers; f public.fee_invoices; g public.student_guardians;
        amt numeric; chg numeric := 0; rcpt text; descr text; nm text; em text; ph text; o jsonb; hold int;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if public.payment_mode() <> 'razorpay' then raise exception 'PAYMENT_MODE'; end if;
  if not public.check_rate_limit('pay:' || uid::text, 20, 3600) then raise exception 'TOO_MANY_REQUESTS'; end if;
  if p_kind = 'booking' then
    perform public.release_expired_holds();
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.status = 'confirmed' and b.amount_paid > 0 then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
    select * into cu from public.customers where id = b.customer_id;
    amt := b.advance_amount; rcpt := b.ref; descr := 'Advance for booking ' || b.ref; nm := cu.name; em := cu.email; ph := cu.phone;
    -- keep the slot while the customer is in Razorpay (max 15 minutes past the normal hold)
    select hold_minutes into hold from public.court_settings where sport = b.sport;
    update public.bookings set hold_expires_at = least(greatest(hold_expires_at, now() + interval '8 minutes'), b.created_at + make_interval(mins => coalesce(hold, 10) + 15))
     where id = b.id;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found or not public.is_guardian_of(f.student_id) then raise exception 'NOT_FOUND'; end if;
    if f.status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
    select sg.* into g from public.student_guardians sg where sg.student_id = f.student_id and sg.email = public._my_email() limit 1;
    chg := public.online_fee_for(f.total);
    amt := f.total + chg; rcpt := f.number; descr := 'Academy fee ' || f.number; nm := g.name; em := g.email; ph := g.phone;
  else
    raise exception 'INVALID_INPUT';
  end if;
  if amt is null or amt < 1 then raise exception 'INVALID_STATE'; end if;
  perform public._sync_pay_mode();                                  -- demo checkout switches off from here on

  o := public._rzp_call('POST', '/orders', jsonb_build_object('amount', round(amt * 100)::bigint, 'currency', 'INR', 'receipt', left(rcpt, 40),
         'notes', jsonb_build_object('kind', p_kind, 'ref', rcpt, 'online_charge', chg)));
  insert into public.payment_transactions (booking_id, invoice_id, user_id, provider, provider_order_id, amount_paise, status, raw)
  values (case when p_kind = 'booking' then p_id end, case when p_kind = 'invoice' then p_id end, uid, 'razorpay', o ->> 'id', round(amt * 100)::bigint, 'created', o);
  return jsonb_build_object('key_id', (select razorpay_key_id from public.payment_config where id = 1), 'order_id', o ->> 'id',
    'amount', round(amt * 100)::bigint, 'online_charge', chg, 'currency', 'INR', 'description', descr,
    'prefill', jsonb_build_object('name', coalesce(nm, ''), 'email', coalesce(em, ''), 'contact', coalesce(ph, '')));
end $$;
revoke all on function public.pay_start(text, uuid) from public, anon;
grant execute on function public.pay_start(text, uuid) to authenticated;

-- user, 22 Dec: automatic invoices on the 1st are OFF for now; admins create them with one click per student
-- (Admin → Fees). Reminders on the reminder days still go out for unpaid invoices. Turn back on in Settings later.
update public.business_settings set auto_invoice = false where id = 1;

create or replace function public.pay_verify(p_order_id text, p_payment_id text, p_signature text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare t public.payment_transactions; sec text := public._rzp_secret(); expected text; p jsonb; m text;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  if coalesce(p_order_id, '') !~ '^order_[A-Za-z0-9]{6,40}$' or coalesce(p_payment_id, '') !~ '^pay_[A-Za-z0-9]{6,40}$' or coalesce(p_signature, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'PAYMENT_INVALID';
  end if;
  select * into t from public.payment_transactions where provider = 'razorpay' and provider_order_id = p_order_id;
  if not found then raise exception 'PAYMENT_INVALID'; end if;
  expected := encode(extensions.hmac(convert_to(p_order_id || '|' || p_payment_id, 'UTF8'), convert_to(sec, 'UTF8'), 'sha256'), 'hex');
  if sec is null or expected <> lower(p_signature) then
    update public.payment_transactions set error = 'Signature mismatch', updated_at = now() where id = t.id and status <> 'paid';
    raise exception 'PAYMENT_INVALID';
  end if;
  begin p := public._rzp_call('GET', '/payments/' || p_payment_id); m := p ->> 'method'; exception when others then m := null; end;
  perform public._pay_apply(t.id, p_payment_id, m, lower(p_signature));
  -- Razorpay's own convenience fee (if switched on in Razorpay) comes on top of our amount: keep it on the receipt
  if t.invoice_id is not null and coalesce((p ->> 'amount')::bigint, 0) > t.amount_paise then
    update public.fee_invoices set online_fee = ((p ->> 'amount')::bigint - t.amount_paise) / 100.0 where id = t.invoice_id;
  end if;
  return case when t.booking_id is not null then jsonb_build_object('kind', 'booking', 'booking', public._booking_json(t.booking_id))
              else jsonb_build_object('kind', 'invoice', 'invoice', (select to_jsonb(fi) from public.fee_invoices fi where fi.id = t.invoice_id)) end;
end $$;
revoke all on function public.pay_verify(text, text, text) from public, anon;
grant execute on function public.pay_verify(text, text, text) to authenticated;

create or replace function public.pay_reconcile() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; ps jsonb; it jsonb; n int := 0; got boolean; uid uuid := auth.uid(); adm boolean := uid is null or public.is_admin();
begin
  if public.payment_mode() <> 'razorpay' then return 0; end if;
  for t in select * from public.payment_transactions
            where provider = 'razorpay' and status = 'created' and created_at > now() - interval '3 days'
              and created_at < now() - interval '20 seconds' and (adm or user_id = uid)
            order by created_at desc limit 15 loop
    got := false;
    begin
      ps := public._rzp_call('GET', '/orders/' || t.provider_order_id || '/payments');
      for it in select * from jsonb_array_elements(coalesce(ps -> 'items', '[]'::jsonb)) loop
        if it ->> 'status' = 'authorized' then
          it := public._rzp_call('POST', '/payments/' || (it ->> 'id') || '/capture', jsonb_build_object('amount', coalesce((it ->> 'amount')::bigint, t.amount_paise), 'currency', 'INR'));
        end if;
        if it ->> 'status' = 'captured' then
          perform public._pay_apply(t.id, it ->> 'id', it ->> 'method', null); n := n + 1; got := true; exit;
        end if;
      end loop;
      if not got and t.created_at < now() - interval '1 day' then
        update public.payment_transactions set status = 'failed', error = 'Not paid', updated_at = now() where id = t.id;
      end if;
    exception when others then
      update public.payment_transactions set error = left(sqlerrm, 200), updated_at = now() where id = t.id;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.pay_reconcile() from public, anon;
grant execute on function public.pay_reconcile() to authenticated;


-- ================= 019_terms_coaching_hours.sql =================
-- 019: booking terms show the current academy coaching hours on the turf (user, 22 Dec 2026)
--   Weekdays Mon–Fri 4:30–6:30 PM (U-8/U-10 4:30–5:30, U-12/U-14 5:30–6:30), Weekends Sat–Sun 5–6 PM.
-- Safe to run again.
update public.court_settings
   set terms = regexp_replace(terms,
         '5\. The turf is reserved for coaching[^\n]*',
         '5. The turf is reserved for academy coaching on Weekdays (Mon–Fri) 4:30–6:30 PM and Weekends (Sat–Sun) 5:00–6:00 PM.')
 where sport = 'football';


-- ================= 020_zoho_crm.sql =================
-- 020: Zoho CRM sync (Marina FC org only, India data centre). User, 22 Dec 2026.
--   Website enquiries, academy registrations, coach applications -> Leads
--   Families (one per parent email)                                -> Accounts
--   Parents                                                        -> Contacts (linked to the family)
--   Students (enrolment: batch, monthly fee, status, fees due)    -> Deals (linked to family + parent)
--
-- One way: the website's database is the source; Zoho gets a copy within a minute.
-- Everything runs inside Postgres with the "http" extension. No Edge Function, no service role.
-- The Zoho Client ID, Client Secret and refresh token are kept ONLY in Supabase Vault
-- (names zoho_client_id, zoho_client_secret, zoho_refresh_token). The admin connects from
-- Admin -> Settings -> Zoho CRM; the browser never gets them back.
-- Every call carries the Marina FC org id, and the connection is refused unless Zoho says it is
-- that org, so nothing can land in another Zoho org the same login can open.
-- Run after 019. Safe to run again, but if you re-run it, re-run 021 and 022 after it (they extend these functions).

do $$ begin create extension if not exists http with schema extensions; exception when others then raise notice 'http extension: %', sqlerrm; end $$;

create table if not exists public.zoho_config (
  id            int primary key default 1 check (id = 1),
  org_id        text not null default '60081461217',          -- crm.zoho.in/crm/org60081461217
  accounts_url  text not null default 'https://accounts.zoho.in',
  api_url       text not null default 'https://www.zohoapis.in',
  enabled       boolean not null default false,
  org_name      text,
  connected_at  timestamptz,
  access_token  text,                                        -- short-lived (1 hour), refreshed automatically
  token_expires timestamptz,
  last_sync_at  timestamptz,
  last_error    text,
  updated_at    timestamptz not null default now()
);
insert into public.zoho_config (id) values (1) on conflict (id) do nothing;

-- which Zoho record each website record became
create table if not exists public.zoho_links (
  entity    text not null check (entity in ('lead', 'account', 'contact', 'deal')),
  local_key text not null,                 -- lead id / parent email / parent email / student id
  zoho_id   text not null,
  synced_at timestamptz not null default now(),
  primary key (entity, local_key)
);
-- waiting to be sent
create table if not exists public.zoho_queue (
  entity     text not null check (entity in ('lead', 'contact', 'deal')),
  local_key  text not null,
  queued_at  timestamptz not null default now(),
  attempts   int not null default 0,
  last_error text,
  primary key (entity, local_key)
);
alter table public.zoho_config enable row level security;
alter table public.zoho_links  enable row level security;
alter table public.zoho_queue  enable row level security;
revoke all on public.zoho_config, public.zoho_links, public.zoho_queue from anon, authenticated;

-- ---------- Vault helpers (server only) ----------
create or replace function public._zoho_secret(p_name text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into s using p_name;
  return nullif(trim(s), '');
end $$;
revoke all on function public._zoho_secret(text) from public, anon, authenticated;

create or replace function public._zoho_put_secret(p_name text, p_value text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid;
begin
  execute 'select id from vault.secrets where name = $1 order by created_at desc limit 1' into sid using p_name;
  if sid is null then perform vault.create_secret(p_value, p_name);
  else perform vault.update_secret(sid, p_value); end if;
end $$;
revoke all on function public._zoho_put_secret(text, text) from public, anon, authenticated;

create or replace function public._form(p jsonb) returns text language sql immutable as $$
  select string_agg(k || '=' || replace(replace(replace(replace(replace(v, '%', '%25'), '&', '%26'), '+', '%2B'), '=', '%3D'), ' ', '%20'), '&')
    from jsonb_each_text(p) as t(k, v)
$$;

-- ---------- OAuth ----------
create or replace function public._zoho_oauth(p_params jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1); r record; j jsonb;
begin
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000'); exception when others then null; end;
  select * into r from extensions.http(('POST', c.accounts_url || '/oauth/v2/token', array[]::extensions.http_header[],
      'application/x-www-form-urlencoded', public._form(p_params))::extensions.http_request);
  begin j := r.content::jsonb; exception when others then j := jsonb_build_object('error', left(coalesce(r.content, ''), 200)); end;
  if r.status not between 200 and 299 or j ? 'error' or not j ? 'access_token' then
    raise exception 'ZOHO_AUTH: %', coalesce(j->>'error', r.status::text);
  end if;
  return j;
end $$;
revoke all on function public._zoho_oauth(jsonb) from public, anon, authenticated;

create or replace function public._zoho_token() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1); j jsonb;
begin
  if c.access_token is not null and c.token_expires > now() + interval '2 minutes' then return c.access_token; end if;
  if public._zoho_secret('zoho_refresh_token') is null then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  j := public._zoho_oauth(jsonb_build_object('grant_type', 'refresh_token', 'refresh_token', public._zoho_secret('zoho_refresh_token'),
         'client_id', public._zoho_secret('zoho_client_id'), 'client_secret', public._zoho_secret('zoho_client_secret')));
  update public.zoho_config set access_token = j->>'access_token',
         token_expires = now() + make_interval(secs => coalesce((j->>'expires_in')::int, 3600)), updated_at = now() where id = 1;
  return j->>'access_token';
end $$;
revoke all on function public._zoho_token() from public, anon, authenticated;

-- one CRM API call; returns {status, body}
create or replace function public._zoho_call(p_method text, p_path text, p_body jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1); tok text := public._zoho_token(); r record; j jsonb;
begin
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000'); exception when others then null; end;
  select * into r from extensions.http((p_method, c.api_url || '/crm/v8' || p_path,
      array[extensions.http_header('Authorization', 'Zoho-oauthtoken ' || tok), extensions.http_header('X-CRM-ORG', c.org_id)],
      'application/json', coalesce(p_body::text, ''))::extensions.http_request);
  if r.status = 401 then   -- token revoked or expired early: forget it so the next run refreshes
    update public.zoho_config set access_token = null where id = 1;
  end if;
  begin j := nullif(r.content, '')::jsonb; exception when others then j := to_jsonb(left(r.content, 300)); end;
  return jsonb_build_object('status', r.status, 'body', coalesce(j, '{}'::jsonb));
end $$;
revoke all on function public._zoho_call(text, text, jsonb) from public, anon, authenticated;

-- create or update one record; drops a field Zoho rejects (e.g. a picklist value) and tries once more.
-- Returns the Zoho record id.
create or replace function public._zoho_save(p_entity text, p_key text, p_module text, p_rec jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare zid text := (select zoho_id from public.zoho_links where entity = p_entity and local_key = p_key);
        rec jsonb := p_rec; res jsonb; row1 jsonb; tries int := 0; bad text;
begin
  loop
    tries := tries + 1;
    if zid is not null then
      res := public._zoho_call('PUT', '/' || p_module, jsonb_build_object('data', jsonb_build_array(rec || jsonb_build_object('id', zid)), 'trigger', '[]'::jsonb));
    else
      res := public._zoho_call('POST', '/' || p_module, jsonb_build_object('data', jsonb_build_array(rec), 'trigger', '[]'::jsonb));
    end if;
    row1 := res #> '{body,data,0}';
    if row1->>'status' = 'success' then
      zid := coalesce(zid, row1 #>> '{details,id}');
      insert into public.zoho_links (entity, local_key, zoho_id) values (p_entity, p_key, zid)
        on conflict (entity, local_key) do update set zoho_id = excluded.zoho_id, synced_at = now();
      return zid;
    end if;
    exit when tries >= 3;
    bad := row1 #>> '{details,api_name}';
    if zid is not null and (row1->>'code' in ('INVALID_DATA', 'RECORD_NOT_FOUND') and (bad = 'id' or bad is null)
                            or (res->>'status')::int = 404) then
      zid := null; delete from public.zoho_links where entity = p_entity and local_key = p_key;   -- deleted in Zoho: make it again
    elsif row1->>'code' = 'MANDATORY_NOT_FOUND' and bad = 'Pipeline' and not rec ? 'Pipeline' then
      rec := rec || jsonb_build_object('Pipeline', 'Standard (Standard)');
    elsif row1->>'code' = 'INVALID_DATA' and bad is not null and rec ? bad and bad not in ('Last_Name', 'Account_Name', 'Deal_Name', 'Company') then
      rec := rec - bad;
    else
      exit;
    end if;
  end loop;
  raise exception 'ZOHO % %: %', p_module, coalesce(row1->>'code', res->>'status'),
    left(coalesce(row1->>'message', res #>> '{body,message}', res->>'body', ''), 200) || coalesce(' (' || (row1 #>> '{details,api_name}') || ')', '');
end $$;
revoke all on function public._zoho_save(text, text, text, jsonb) from public, anon, authenticated;

create or replace function public._jclean(p jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(p) t(k, v) where v <> 'null'::jsonb and v <> '""'::jsonb
$$;

-- ---------- what each record looks like in Zoho ----------
-- family (Account) + parent (Contact), keyed by the parent's email
create or replace function public._zoho_sync_contact(p_email text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare g record; kids text; acc text; nm text;
begin
  select max(sg.name) filter (where coalesce(trim(sg.name), '') <> '') as name, max(sg.phone) as phone, max(sg.relation) as relation
    into g from public.student_guardians sg where sg.email = lower(p_email);
  select string_agg(s.name, ', ' order by s.name) into kids
    from public.student_guardians sg join public.students s on s.id = sg.student_id where sg.email = lower(p_email);
  if kids is null then return null; end if;   -- no longer a parent of anyone
  nm := coalesce(g.name, split_part(p_email, '@', 1));
  acc := public._zoho_save('account', lower(p_email), 'Accounts', public._jclean(jsonb_build_object(
    'Account_Name', left(nm || ' family', 200), 'Phone', g.phone,
    'Description', 'Marina FC academy family. Players: ' || kids || '. Parent email: ' || lower(p_email))));
  return public._zoho_save('contact', lower(p_email), 'Contacts', public._jclean(jsonb_build_object(
    'Last_Name', left(nm, 80), 'Email', lower(p_email), 'Phone', g.phone, 'Mobile', g.phone,
    'Account_Name', jsonb_build_object('id', acc),
    'Description', 'Parent' || coalesce(' (' || g.relation || ')', '') || ' of ' || kids || '. From the Marina FC website.')));
end $$;
revoke all on function public._zoho_sync_contact(text) from public, anon, authenticated;

-- student enrolment (Deal)
create or replace function public._zoho_sync_deal(p_student uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare s record; bs public.business_settings := (select b from public.business_settings b where id = 1);
        par text; con text; acc text; fee numeric; due numeric; lastpaid date; age int;
begin
  select st.*, p.name as program_name into s from public.students st left join public.academy_programs p on p.id = st.program_id where st.id = p_student;
  if not found then return null; end if;
  select sg.email into par from public.student_guardians sg where sg.student_id = p_student order by sg.created_at limit 1;
  if par is not null then
    con := public._zoho_sync_contact(par);
    acc := (select zoho_id from public.zoho_links where entity = 'account' and local_key = par);
  end if;
  fee := coalesce(s.monthly_fee, case s.plan when 'weekend' then bs.weekend_fee else bs.weekday_fee end, 0);
  select coalesce(sum(f.total), 0) into due from public.fee_invoices f where f.student_id = p_student and f.status = 'unpaid';
  select max(f.paid_at at time zone 'Asia/Kolkata')::date into lastpaid from public.fee_invoices f where f.student_id = p_student and f.status = 'paid';
  age := case when s.dob is not null then extract(year from age((now() at time zone 'Asia/Kolkata')::date, s.dob))::int end;
  return public._zoho_save('deal', p_student::text, 'Deals', public._jclean(jsonb_build_object(
    'Deal_Name', left(s.name || ' – ' || coalesce(s.program_name, 'Academy') || ' (' || initcap(coalesce(s.plan, 'weekday')) || ')', 120),
    'Stage', case s.status when 'left' then 'Closed Lost' else 'Closed Won' end,
    'Closing_Date', to_char(s.joined_on, 'YYYY-MM-DD'),
    'Amount', fee,
    'Type', 'New Business',
    'Account_Name', case when acc is not null then jsonb_build_object('id', acc) end,
    'Contact_Name', case when con is not null then jsonb_build_object('id', con) end,
    'Description', concat_ws(E'\n',
      'Student: ' || s.name,
      'Status: ' || initcap(s.status),
      'Batch: ' || initcap(coalesce(s.plan, 'weekday')),
      'Programme: ' || coalesce(s.program_name, '-'),
      'Monthly fee: Rs ' || fee,
      'Date of birth: ' || coalesce(to_char(s.dob, 'DD Mon YYYY'), '-') || coalesce(' (age ' || age || ')', ''),
      'Gender: ' || coalesce(s.gender, '-'),
      'Joined on: ' || to_char(s.joined_on, 'DD Mon YYYY'),
      'Fees due: Rs ' || due,
      'Last paid on: ' || coalesce(to_char(lastpaid, 'DD Mon YYYY'), '-'),
      'Website ID: ' || s.id))));
end $$;
revoke all on function public._zoho_sync_deal(uuid) from public, anon, authenticated;

-- website form (Lead)
create or replace function public._zoho_sync_lead(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.leads; nm text;
begin
  select * into l from public.leads where id = p_id;
  if not found then return null; end if;
  nm := coalesce(l.parent_name, l.name);
  return public._zoho_save('lead', p_id::text, 'Leads', public._jclean(jsonb_build_object(
    'Last_Name', left(nm, 80),
    'Company', case l.kind when 'job' then 'Coach application' when 'registration' then 'Academy registration' else 'Website enquiry' end,
    'Designation', case l.kind when 'job' then left(l.role, 100) end,
    'Email', l.email, 'Phone', l.phone, 'Mobile', coalesce(l.whatsapp, l.phone),
    'Lead_Status', case l.status when 'new' then 'Not Contacted' when 'contacted' then 'Contacted'
                                 when 'trial' then 'Contact in Future' when 'joined' then 'Pre-Qualified' else 'Lost Lead' end,
    'Description', concat_ws(E'\n',
      'Ref: ' || l.ref || ' (' || case l.kind when 'job' then 'coach application' when 'registration' then 'academy registration' else 'enquiry' end || ')',
      'Status on website: ' || l.status,
      case when l.kind = 'registration' then 'Player: ' || l.name end,
      'Programme: ' || l.program, 'Batch: ' || l.plan,
      'Date of birth: ' || to_char(l.dob, 'DD Mon YYYY'), 'Gender: ' || l.gender,
      case when l.wants_trial then 'Wants a free trial' end,
      'Role: ' || l.role,
      'Licence: ' || (l.details->>'licence'), 'Experience: ' || (l.details->>'experience') || ' years', 'Area: ' || (l.details->>'area'),
      case when l.resume_path is not null then 'CV uploaded (open it in the website admin)' end,
      'Subject: ' || l.subject, 'Message: ' || l.message,
      'Received: ' || to_char(l.created_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH12:MI AM')))));
end $$;
revoke all on function public._zoho_sync_lead(uuid) from public, anon, authenticated;

-- ---------- queue ----------
create or replace function public._zoho_enqueue(p_entity text, p_key text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_key is null or not coalesce((select enabled from public.zoho_config where id = 1), false) then return; end if;
  insert into public.zoho_queue (entity, local_key) values (p_entity, p_key)
    on conflict (entity, local_key) do update set queued_at = now(), attempts = 0, last_error = null;
end $$;
revoke all on function public._zoho_enqueue(text, text) from public, anon, authenticated;

create or replace function public._zoho_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end; o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
begin
  begin
    if tg_table_name = 'leads' then
      perform public._zoho_enqueue('lead', n->>'id');
    elsif tg_table_name = 'students' then
      perform public._zoho_enqueue('deal', n->>'id');
    elsif tg_table_name = 'student_guardians' then
      perform public._zoho_enqueue('contact', n->>'email');
      perform public._zoho_enqueue('contact', o->>'email');
      perform public._zoho_enqueue('deal', coalesce(n->>'student_id', o->>'student_id'));
    elsif tg_table_name = 'fee_invoices' then
      perform public._zoho_enqueue('deal', n->>'student_id');
    end if;
  exception when others then raise warning 'zoho enqueue skipped: %', sqlerrm;   -- never block the website
  end;
  return null;
end $$;
drop trigger if exists trg_zoho on public.leads;
create trigger trg_zoho after insert or update on public.leads for each row execute function public._zoho_trg();
drop trigger if exists trg_zoho on public.students;
create trigger trg_zoho after insert or update on public.students for each row execute function public._zoho_trg();
drop trigger if exists trg_zoho on public.student_guardians;
create trigger trg_zoho after insert or update or delete on public.student_guardians for each row execute function public._zoho_trg();
drop trigger if exists trg_zoho on public.fee_invoices;
create trigger trg_zoho after insert or update on public.fee_invoices for each row execute function public._zoho_trg();

-- send what is waiting (cron every minute, and "Sync now")
create or replace function public.zoho_sync(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; done int := 0; failed int := 0;
begin
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then return jsonb_build_object('sent', 0, 'failed', 0); end if;
  if not pg_try_advisory_xact_lock(hashtext('mfc-zoho-sync')) then return jsonb_build_object('sent', 0, 'failed', 0, 'busy', true); end if;
  for q in select * from public.zoho_queue where attempts < 5
           order by case entity when 'contact' then 1 when 'deal' then 2 else 3 end, queued_at limit greatest(1, least(p_limit, 200)) loop
    begin
      case q.entity
        when 'lead'    then perform public._zoho_sync_lead(q.local_key::uuid);
        when 'contact' then perform public._zoho_sync_contact(q.local_key);
        when 'deal'    then perform public._zoho_sync_deal(q.local_key::uuid);
      end case;
      delete from public.zoho_queue where entity = q.entity and local_key = q.local_key and queued_at = q.queued_at;
      done := done + 1;
    exception when others then
      update public.zoho_queue set attempts = attempts + 1, last_error = left(sqlerrm, 300) where entity = q.entity and local_key = q.local_key;
      update public.zoho_config set last_error = left(sqlerrm, 300) where id = 1;
      failed := failed + 1;
      exit when sqlerrm like 'ZOHO_AUTH%' or sqlerrm like 'ZOHO_NOT_CONNECTED%';   -- no point trying the rest
    end;
  end loop;
  update public.zoho_config set last_sync_at = now(), last_error = case when failed = 0 then null else last_error end where id = 1;
  return jsonb_build_object('sent', done, 'failed', failed);
end $$;
revoke all on function public.zoho_sync(int) from public, anon, authenticated;

-- ---------- admin ----------
create or replace function public.zoho_status() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1);
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object(
    'connected', c.enabled and public._zoho_secret('zoho_refresh_token') is not null,
    'org_id', c.org_id, 'org_name', c.org_name, 'connected_at', c.connected_at,
    'last_sync_at', c.last_sync_at, 'last_error', c.last_error,
    'http_ready', to_regprocedure('extensions.http(extensions.http_request)') is not null,
    'waiting', (select count(*) from public.zoho_queue where attempts < 5),
    'failed', (select count(*) from public.zoho_queue where attempts >= 5),
    'failures', coalesce((select jsonb_agg(jsonb_build_object('entity', entity, 'error', last_error) order by queued_at desc)
                          from (select * from public.zoho_queue where attempts > 0 order by queued_at desc limit 5) x), '[]'),
    'linked', jsonb_build_object(
      'leads', (select count(*) from public.zoho_links where entity = 'lead'),
      'accounts', (select count(*) from public.zoho_links where entity = 'account'),
      'contacts', (select count(*) from public.zoho_links where entity = 'contact'),
      'deals', (select count(*) from public.zoho_links where entity = 'deal')));
end $$;
revoke all on function public.zoho_status() from public, anon;
grant execute on function public.zoho_status() to authenticated;

-- connect: the admin pastes the Self Client's Client ID, Client Secret and a fresh grant code.
-- All three go straight to Vault. Refused unless Zoho says the token belongs to the Marina FC org.
create or replace function public.zoho_connect(p_client_id text, p_client_secret text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb; org jsonb; res jsonb; want text := (select org_id from public.zoho_config where id = 1);
begin
  if not public.is_owner() then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(trim(p_client_id), '') !~ '^1000\.[A-Za-z0-9]{10,}$' or char_length(coalesce(trim(p_client_secret), '')) < 20
     or coalesce(trim(p_code), '') !~ '^1000\.[a-f0-9]+\.[a-f0-9]+$' then
    raise exception 'ZOHO_INPUT';
  end if;
  j := public._zoho_oauth(jsonb_build_object('grant_type', 'authorization_code', 'code', trim(p_code),
         'client_id', trim(p_client_id), 'client_secret', trim(p_client_secret)));
  if coalesce(j->>'refresh_token', '') = '' then raise exception 'ZOHO_AUTH: no refresh token'; end if;
  update public.zoho_config set access_token = j->>'access_token', token_expires = now() + make_interval(secs => coalesce((j->>'expires_in')::int, 3600)),
         api_url = coalesce(nullif(j->>'api_domain', ''), api_url), updated_at = now() where id = 1;
  -- which org is this?
  res := public._zoho_call('GET', '/org');
  org := res #> '{body,org,0}';
  if org is null or coalesce(org->>'zgid', '') <> want and coalesce(org->>'domain_name', '') <> 'org' || want then
    update public.zoho_config set access_token = null, token_expires = null where id = 1;
    raise exception 'ZOHO_WRONG_ORG: %', coalesce(org->>'company_name', res->>'status');
  end if;
  perform public._zoho_put_secret('zoho_client_id', trim(p_client_id));
  perform public._zoho_put_secret('zoho_client_secret', trim(p_client_secret));
  perform public._zoho_put_secret('zoho_refresh_token', j->>'refresh_token');
  update public.zoho_config set enabled = true, org_name = org->>'company_name', connected_at = now(), last_error = null where id = 1;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_connect(text, text, text) from public, anon;
grant execute on function public.zoho_connect(text, text, text) to authenticated;

create or replace function public.zoho_sync_now() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  update public.zoho_queue set attempts = 0 where attempts >= 5;    -- give failed ones another go
  r := public.zoho_sync(25);
  return public.zoho_status() || jsonb_build_object('sent', r->'sent');
end $$;
revoke all on function public.zoho_sync_now() from public, anon;
grant execute on function public.zoho_sync_now() to authenticated;

-- copy everything already on the website (safe to repeat: existing Zoho records are updated, not duplicated)
create or replace function public.zoho_copy_all() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  perform public._zoho_enqueue('lead', id::text) from public.leads;
  perform public._zoho_enqueue('contact', email) from (select distinct email from public.student_guardians) g;
  perform public._zoho_enqueue('deal', id::text) from public.students;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_copy_all() from public, anon;
grant execute on function public.zoho_copy_all() to authenticated;

create or replace function public.zoho_disconnect() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_owner() then raise exception 'NOT_ALLOWED'; end if;
  update public.zoho_config set enabled = false, access_token = null, token_expires = null, updated_at = now() where id = 1;
  delete from public.zoho_queue;
  if to_regclass('vault.secrets') is not null then
    execute 'delete from vault.secrets where name in (''zoho_client_id'', ''zoho_client_secret'', ''zoho_refresh_token'')';
  end if;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_disconnect() from public, anon;
grant execute on function public.zoho_disconnect() to authenticated;

-- every minute: send what is waiting
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mfc-zoho-sync';
    perform cron.schedule('mfc-zoho-sync', '* * * * *', 'select public.zoho_sync(50);');
  end if;
exception when others then raise notice 'pg_cron schedule skipped: %', sqlerrm;
end $$;


-- ================= 021_zoho_books.sql =================
-- 021: Zoho Books sync for academy fee invoices (Marina FC Books org only). User, 22 Dec 2026.
--   Website fee invoice  -> Books invoice for the parent (customer), no tax, reference = MFC-… number, marked Sent
--   Marked paid          -> Books customer payment against that invoice
--   Cancelled            -> Books invoice voided
--   The Books invoice number is written back to fee_invoices.zoho_invoice_no.
-- Uses the same Zoho connection as 020 (refresh token in Vault). The code must include the Books scopes:
--   ZohoCRM.modules.ALL,ZohoCRM.org.READ,ZohoBooks.contacts.ALL,ZohoBooks.invoices.ALL,ZohoBooks.customerpayments.ALL,ZohoBooks.settings.ALL
-- Books starts only after the owner saves the Books Organization ID in Admin -> Settings -> Zoho.
-- An invoice that already had a Zoho invoice number typed in by hand is left alone (it is already in Books).
-- Run after 020. Safe to run again (if you re-run it, re-run 022 after it).

alter table public.zoho_config add column if not exists books_org_id   text;
alter table public.zoho_config add column if not exists books_org_name text;
alter table public.zoho_config add column if not exists books_item_id  text;

alter table public.zoho_links drop constraint if exists zoho_links_entity_check;
alter table public.zoho_links add constraint zoho_links_entity_check
  check (entity in ('lead', 'account', 'contact', 'deal', 'customer', 'booking', 'books_contact', 'books_invoice', 'books_payment', 'books_void', 'books_refund'));
alter table public.zoho_queue drop constraint if exists zoho_queue_entity_check;
alter table public.zoho_queue add constraint zoho_queue_entity_check check (entity in ('lead', 'contact', 'deal', 'invoice', 'booking'));

-- one Books API call. Raises ZOHO_BOOKS on any failure; returns the JSON body.
create or replace function public._books_call(p_method text, p_path text, p_body jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1); tok text; r record; j jsonb;
begin
  if c.books_org_id is null then raise exception 'ZOHO_BOOKS_OFF'; end if;
  tok := public._zoho_token();
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000'); exception when others then null; end;
  select * into r from extensions.http((p_method,
      c.api_url || '/books/v3' || p_path || case when p_path like '%?%' then '&' else '?' end || 'organization_id=' || c.books_org_id,
      array[extensions.http_header('Authorization', 'Zoho-oauthtoken ' || tok)],
      'application/json', coalesce(p_body::text, ''))::extensions.http_request);
  if r.status = 401 then update public.zoho_config set access_token = null where id = 1; end if;
  begin j := nullif(r.content, '')::jsonb; exception when others then j := jsonb_build_object('message', left(coalesce(r.content, ''), 200)); end;
  if r.status not between 200 and 299 or coalesce((j->>'code')::int, 0) <> 0 then
    raise exception 'ZOHO_BOOKS % %: %', r.status, coalesce(j->>'code', ''), left(coalesce(j->>'message', ''), 200);
  end if;
  return coalesce(j, '{}');
end $$;
revoke all on function public._books_call(text, text, jsonb) from public, anon, authenticated;

-- the service item used on every fee line ("Academy monthly fee"), found or made once
create or replace function public._books_item() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare iid text := (select books_item_id from public.zoho_config where id = 1); j jsonb;
begin
  if iid is not null then return iid; end if;
  j := public._books_call('GET', '/items?name=' || 'Academy%20monthly%20fee');
  iid := j #>> '{items,0,item_id}';
  if iid is null then
    j := public._books_call('POST', '/items', jsonb_build_object('name', 'Academy monthly fee', 'rate', 0, 'product_type', 'service',
           'description', 'Marina FC football academy monthly coaching fee'));
    iid := j #>> '{item,item_id}';
  end if;
  update public.zoho_config set books_item_id = iid where id = 1;
  return iid;
end $$;
revoke all on function public._books_item() from public, anon, authenticated;

-- the parent as a Books customer (matched by email first, so nothing is duplicated)
create or replace function public._books_customer(p_email text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare cid text := (select zoho_id from public.zoho_links where entity = 'books_contact' and local_key = lower(p_email));
        g record; j jsonb; nm text;
begin
  if cid is not null then return cid; end if;
  select max(sg.name) filter (where coalesce(trim(sg.name), '') <> '') as name, max(sg.phone) as phone
    into g from public.student_guardians sg where sg.email = lower(p_email);
  nm := coalesce(g.name, split_part(p_email, '@', 1));
  j := public._books_call('GET', '/contacts?contact_type=customer&email=' || replace(replace(lower(p_email), '+', '%2B'), '@', '%40'));
  cid := j #>> '{contacts,0,contact_id}';
  if cid is null then
    j := public._books_call('POST', '/contacts', public._jclean(jsonb_build_object(
      'contact_name', left(nm, 100), 'contact_type', 'customer', 'customer_sub_type', 'individual',
      'contact_persons', jsonb_build_array(public._jclean(jsonb_build_object('first_name', left(nm, 100), 'email', lower(p_email),
                                                                              'mobile', g.phone, 'is_primary_contact', true))),
      'notes', 'Parent at Marina FC academy (from the website)')));
    cid := j #>> '{contact,contact_id}';
  end if;
  insert into public.zoho_links (entity, local_key, zoho_id) values ('books_contact', lower(p_email), cid)
    on conflict (entity, local_key) do update set zoho_id = excluded.zoho_id, synced_at = now();
  return cid;
end $$;
revoke all on function public._books_customer(text) from public, anon, authenticated;

-- one website invoice -> Books (create / update while unpaid / payment / void)
create or replace function public._books_sync_invoice(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.fee_invoices; s public.students; par text; cust text; bid text; bno text; j jsonb; body jsonb; amt numeric; mode text;
begin
  select * into f from public.fee_invoices where id = p_id;
  if not found then return null; end if;
  select * into s from public.students where id = f.student_id;
  bid := (select zoho_id from public.zoho_links where entity = 'books_invoice' and local_key = p_id::text);

  if bid is null then
    if f.status = 'cancelled' then return null; end if;                    -- never reached Books: nothing to do
    if f.zoho_invoice_no is not null then return null; end if;             -- already put in Books by hand
    select sg.email into par from public.student_guardians sg where sg.student_id = f.student_id order by sg.created_at limit 1;
    if par is null then raise exception 'ZOHO_BOOKS: % has no parent email, so there is no Books customer', s.name; end if;
    cust := public._books_customer(par);
  end if;

  body := jsonb_build_object(
    'reference_number', f.number,
    'date', to_char(f.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
    'due_date', to_char(greatest(coalesce(f.due_date, (f.created_at at time zone 'Asia/Kolkata')::date), (f.created_at at time zone 'Asia/Kolkata')::date), 'YYYY-MM-DD'),  -- Books refuses a due date before the invoice date
    'line_items', jsonb_build_array(jsonb_build_object(
        'item_id', public._books_item(), 'name', 'Academy monthly fee',
        'description', f.description || ' – ' || s.name || ' (' || to_char(f.period_month, 'Mon YYYY') || ')',
        'rate', f.amount, 'quantity', 1)),
    'notes', 'Student: ' || s.name || '. Website invoice ' || f.number || '.',
    'terms', 'No GST: Marina FC is not registered under GST.');

  if bid is null then
    j := public._books_call('POST', '/invoices', body || jsonb_build_object('customer_id', cust));
    bid := j #>> '{invoice,invoice_id}'; bno := j #>> '{invoice,invoice_number}';
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_invoice', p_id::text, bid)
      on conflict (entity, local_key) do update set zoho_id = excluded.zoho_id, synced_at = now();
    perform public._books_call('POST', '/invoices/' || bid || '/status/sent');
    update public.fee_invoices set zoho_invoice_no = bno where id = p_id and zoho_invoice_no is distinct from bno;
  elsif f.status = 'unpaid' and not exists (select 1 from public.zoho_links where entity in ('books_payment', 'books_void') and local_key = p_id::text) then
    perform public._books_call('PUT', '/invoices/' || bid, body);           -- amount or text changed before payment
  end if;

  if f.status = 'paid' and not exists (select 1 from public.zoho_links where entity = 'books_payment' and local_key = p_id::text) then
    cust := coalesce(cust, (select l.zoho_id from public.student_guardians sg join public.zoho_links l on l.entity = 'books_contact' and l.local_key = sg.email
                             where sg.student_id = f.student_id order by sg.created_at limit 1));
    if cust is null then
      j := public._books_call('GET', '/invoices/' || bid);
      cust := j #>> '{invoice,customer_id}';
    end if;
    amt := f.total;
    mode := case f.paid_via when 'cash' then 'cash' when 'card' then 'creditcard' else 'banktransfer' end;
    j := public._books_call('POST', '/customerpayments', public._jclean(jsonb_build_object(
      'customer_id', cust, 'payment_mode', mode, 'amount', amt,
      'date', to_char(coalesce(f.paid_at, now()) at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
      'reference_number', left(coalesce(f.payment_ref, f.number), 50),
      'description', 'Paid via ' || coalesce(f.paid_via, 'website') || ' for ' || f.number,
      'invoices', jsonb_build_array(jsonb_build_object('invoice_id', bid, 'amount_applied', amt)))));
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_payment', p_id::text, coalesce(j #>> '{payment,payment_id}', 'done'))
      on conflict (entity, local_key) do nothing;
  end if;

  if f.status = 'cancelled' and not exists (select 1 from public.zoho_links where entity = 'books_void' and local_key = p_id::text) then
    perform public._books_call('POST', '/invoices/' || bid || '/status/void');
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_void', p_id::text, bid) on conflict (entity, local_key) do nothing;
  end if;
  return bid;
end $$;
revoke all on function public._books_sync_invoice(uuid) from public, anon, authenticated;

-- invoices also go to the queue (only while Books is set up); the Books number written back doesn't re-queue
create or replace function public._zoho_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end; o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
begin
  begin
    if tg_table_name = 'leads' then
      perform public._zoho_enqueue('lead', n->>'id');
    elsif tg_table_name = 'students' then
      perform public._zoho_enqueue('deal', n->>'id');
    elsif tg_table_name = 'student_guardians' then
      perform public._zoho_enqueue('contact', n->>'email');
      perform public._zoho_enqueue('contact', o->>'email');
      perform public._zoho_enqueue('deal', coalesce(n->>'student_id', o->>'student_id'));
    elsif tg_table_name = 'fee_invoices' then
      if o is null or (n - 'zoho_invoice_no') <> (o - 'zoho_invoice_no') then
        perform public._zoho_enqueue('deal', n->>'student_id');
        if (select books_org_id from public.zoho_config where id = 1) is not null then
          perform public._zoho_enqueue('invoice', n->>'id');
        end if;
      end if;
    end if;
  exception when others then raise warning 'zoho enqueue skipped: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function public.zoho_sync(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; done int := 0; failed int := 0;
begin
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then return jsonb_build_object('sent', 0, 'failed', 0); end if;
  if not pg_try_advisory_xact_lock(hashtext('mfc-zoho-sync')) then return jsonb_build_object('sent', 0, 'failed', 0, 'busy', true); end if;
  for q in select * from public.zoho_queue where attempts < 5
           order by case entity when 'contact' then 1 when 'deal' then 2 when 'invoice' then 3 else 4 end, queued_at limit greatest(1, least(p_limit, 200)) loop
    begin
      case q.entity
        when 'lead'    then perform public._zoho_sync_lead(q.local_key::uuid);
        when 'contact' then perform public._zoho_sync_contact(q.local_key);
        when 'deal'    then perform public._zoho_sync_deal(q.local_key::uuid);
        when 'invoice' then perform public._books_sync_invoice(q.local_key::uuid);
      end case;
      delete from public.zoho_queue where entity = q.entity and local_key = q.local_key and queued_at = q.queued_at;
      done := done + 1;
    exception when others then
      update public.zoho_queue set attempts = attempts + 1, last_error = left(sqlerrm, 300) where entity = q.entity and local_key = q.local_key;
      update public.zoho_config set last_error = left(sqlerrm, 300) where id = 1;
      failed := failed + 1;
      exit when sqlerrm like 'ZOHO_AUTH%' or sqlerrm like 'ZOHO_NOT_CONNECTED%';
    end;
  end loop;
  update public.zoho_config set last_sync_at = now(), last_error = case when failed = 0 then null else last_error end where id = 1;
  return jsonb_build_object('sent', done, 'failed', failed);
end $$;
revoke all on function public.zoho_sync(int) from public, anon, authenticated;

create or replace function public.zoho_status() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1);
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object(
    'connected', c.enabled and public._zoho_secret('zoho_refresh_token') is not null,
    'org_id', c.org_id, 'org_name', c.org_name, 'connected_at', c.connected_at,
    'books_org_id', c.books_org_id, 'books_org_name', c.books_org_name,
    'last_sync_at', c.last_sync_at, 'last_error', c.last_error,
    'http_ready', to_regprocedure('extensions.http(extensions.http_request)') is not null,
    'waiting', (select count(*) from public.zoho_queue where attempts < 5),
    'failed', (select count(*) from public.zoho_queue where attempts >= 5),
    'failures', coalesce((select jsonb_agg(jsonb_build_object('entity', entity, 'error', last_error) order by queued_at desc)
                          from (select * from public.zoho_queue where attempts > 0 order by queued_at desc limit 5) x), '[]'),
    'linked', jsonb_build_object(
      'leads', (select count(*) from public.zoho_links where entity = 'lead'),
      'accounts', (select count(*) from public.zoho_links where entity = 'account'),
      'contacts', (select count(*) from public.zoho_links where entity = 'contact'),
      'deals', (select count(*) from public.zoho_links where entity = 'deal'),
      'invoices', (select count(*) from public.zoho_links where entity = 'books_invoice'),
      'payments', (select count(*) from public.zoho_links where entity = 'books_payment')));
end $$;
revoke all on function public.zoho_status() from public, anon;
grant execute on function public.zoho_status() to authenticated;

-- owner: switch Books on for one Books organization (checked against what the Zoho login can open)
create or replace function public.zoho_set_books_org(p_org_id text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb; o jsonb; v_id text := trim(coalesce(p_org_id, ''));
begin
  if not public.is_owner() then raise exception 'NOT_ALLOWED'; end if;
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  if v_id = '' then
    update public.zoho_config set books_org_id = null, books_org_name = null, books_item_id = null where id = 1;
    delete from public.zoho_queue where entity = 'invoice';
    return public.zoho_status();
  end if;
  if v_id !~ '^[0-9]{5,20}$' then raise exception 'ZOHO_INPUT'; end if;
  update public.zoho_config set books_org_id = v_id where id = 1;   -- needed for the call below
  begin
    j := public._books_call('GET', '/organizations');
  exception when others then
    update public.zoho_config set books_org_id = null where id = 1;
    raise exception 'ZOHO_BOOKS_SCOPE: %', sqlerrm;
  end;
  select x into o from jsonb_array_elements(coalesce(j->'organizations', '[]')) x where x->>'organization_id' = v_id;
  if o is null then
    update public.zoho_config set books_org_id = null where id = 1;
    raise exception 'ZOHO_BOOKS_ORG: %', coalesce((select string_agg(x->>'name' || ' (' || (x->>'organization_id') || ')', ', ')
                                                   from jsonb_array_elements(coalesce(j->'organizations', '[]')) x), 'none');
  end if;
  update public.zoho_config set books_org_name = o->>'name', books_item_id = null where id = 1;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_set_books_org(text) from public, anon;
grant execute on function public.zoho_set_books_org(text) to authenticated;

create or replace function public.zoho_copy_all() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  perform public._zoho_enqueue('lead', id::text) from public.leads;
  perform public._zoho_enqueue('contact', email) from (select distinct email from public.student_guardians) g;
  perform public._zoho_enqueue('deal', id::text) from public.students;
  if (select books_org_id from public.zoho_config where id = 1) is not null then
    perform public._zoho_enqueue('invoice', id::text) from public.fee_invoices where status <> 'cancelled';
  end if;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_copy_all() from public, anon;
grant execute on function public.zoho_copy_all() to authenticated;


-- ================= 022_booking_channels.sql =================
-- 022: bookings from other apps (Playo, District, TurfTown, Hudle) + every turf/court booking to Zoho CRM. User, 22 Dec 2026.
--   None of those apps gives venues an open API yet, so staff enter a booking made there in Admin -> Bookings -> New booking,
--   choosing where it came from. It blocks the slot on the website at once (same no-overlap rule as every booking).
--   Every confirmed booking (website, walk-in or another app) and its cancellation goes to Zoho CRM:
--   customer -> Contacts, booking -> Deals ("Turf booking …", amount, date, source in the description).
-- Run after 021. Safe to run again.

alter table public.bookings add column if not exists source       text;
alter table public.bookings add column if not exists external_ref text;
update public.bookings set source = case created_by when 'admin' then 'walk-in' else 'website' end where source is null;
alter table public.bookings alter column source set default 'website';
alter table public.bookings drop constraint if exists bookings_source_check;
alter table public.bookings add constraint bookings_source_check check (source in ('website', 'walk-in', 'playo', 'district', 'turftown', 'hudle', 'other'));
create or replace function public._booking_source_default() returns trigger language plpgsql as $$
begin
  if new.source is null or (tg_op = 'INSERT' and new.source = 'website' and new.created_by = 'admin') then new.source := case new.created_by when 'admin' then 'walk-in' else 'website' end; end if;
  return new;
end $$;
drop trigger if exists trg_booking_source on public.bookings;
create trigger trg_booking_source before insert on public.bookings for each row execute function public._booking_source_default();

alter table public.zoho_links drop constraint if exists zoho_links_entity_check;
alter table public.zoho_links add constraint zoho_links_entity_check
  check (entity in ('lead', 'account', 'contact', 'deal', 'customer', 'booking', 'books_contact', 'books_invoice', 'books_payment', 'books_void', 'books_refund'));
alter table public.zoho_queue drop constraint if exists zoho_queue_entity_check;
alter table public.zoho_queue add constraint zoho_queue_entity_check check (entity in ('lead', 'contact', 'deal', 'invoice', 'booking'));

-- admin: a booking made on the website counter, by phone, or in another app
create or replace function public.admin_create_booking_ext(
  p_source text, p_external_ref text, p_amount numeric,
  p_sport text, p_game text, p_date date, p_start time, p_slots int, p_name text, p_phone text, p_email text,
  p_players int, p_requests text, p_mark_paid boolean, p_size text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb; v_src text := lower(coalesce(nullif(trim(p_source), ''), 'walk-in'));
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if v_src not in ('walk-in', 'playo', 'district', 'turftown', 'hudle', 'other') then raise exception 'INVALID_INPUT'; end if;
  if p_amount is not null and (p_amount < 0 or p_amount > 100000) then raise exception 'INVALID_INPUT'; end if;
  if v_src <> 'walk-in' and p_external_ref is not null and exists (select 1 from public.bookings where source = v_src and external_ref = left(trim(p_external_ref), 60) and status in ('pending', 'confirmed')) then
    raise exception 'DUPLICATE_EXTERNAL';
  end if;
  j := public.admin_create_booking_game(p_sport, p_game, p_date, p_start, p_slots, p_name, p_phone, p_email, p_players, p_requests, p_mark_paid, p_size);
  update public.bookings set source = v_src, external_ref = nullif(left(trim(coalesce(p_external_ref, '')), 60), ''),
         amount = coalesce(p_amount, amount),
         amount_paid = case when payment_status = 'paid' then coalesce(p_amount, amount) else amount_paid end
   where id = (j->>'id')::uuid;
  return public._booking_json((j->>'id')::uuid) || jsonb_build_object('source', v_src);
end $$;
revoke all on function public.admin_create_booking_ext(text, text, numeric, text, text, date, time, int, text, text, text, int, text, boolean, text) from public, anon;
grant execute on function public.admin_create_booking_ext(text, text, numeric, text, text, date, time, int, text, text, text, int, text, boolean, text) to authenticated;

create or replace function public.admin_list_bookings(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(public._booking_json(b.id) || jsonb_build_object('created_by', b.created_by,
            'has_account', c.user_id is not null, 'source', b.source, 'external_ref', b.external_ref) order by b.start_ts desc)
     from public.bookings b join public.customers c on c.id = b.customer_id
    where (p_from is null or b.start_ts >= p_from::timestamp) and (p_to is null or b.start_ts < (p_to + 1)::timestamp)), '[]'::jsonb);
end $$;

-- ---------- Zoho: booking customer -> Contacts, booking -> Deals ----------
create or replace function public._zoho_sync_booking(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare b record; con text; src text; zid text := (select zoho_id from public.zoho_links where entity = 'booking' and local_key = p_id::text);
begin
  select bk.*, cu.name as cname, cu.phone as cphone, cu.email as cemail, ct.name as court
    into b from public.bookings bk join public.customers cu on cu.id = bk.customer_id join public.courts ct on ct.id = bk.court_id where bk.id = p_id;
  if not found then return null; end if;
  if b.status not in ('confirmed', 'cancelled') or (b.status = 'cancelled' and zid is null and b.paid_at is null) then return null; end if;
  src := case b.source when 'playo' then 'Playo' when 'district' then 'District' when 'turftown' then 'TurfTown' when 'hudle' then 'Hudle'
                       when 'walk-in' then 'Walk-in / phone' when 'other' then 'Other app' else 'Website' end;
  con := public._zoho_save('customer', b.customer_id::text, 'Contacts', public._jclean(jsonb_build_object(
    'Last_Name', left(b.cname, 80), 'Phone', b.cphone, 'Mobile', b.cphone, 'Email', b.cemail,
    'Description', 'Turf / court customer at Marina FC.')));
  return public._zoho_save('booking', p_id::text, 'Deals', public._jclean(jsonb_build_object(
    'Deal_Name', left(initcap(coalesce(b.game, b.sport)) || ' booking ' || b.ref || ' – ' || to_char(b.start_ts, 'DD Mon HH12:MI AM') || ' (' || src || ')', 120),
    'Stage', case when b.status = 'cancelled' then 'Closed Lost' else 'Closed Won' end,
    'Closing_Date', to_char(b.start_ts, 'YYYY-MM-DD'),
    'Amount', b.amount,
    'Type', 'New Business',
    'Contact_Name', jsonb_build_object('id', con),
    'Description', concat_ws(E'\n',
      'Booking: ' || b.ref, 'Booked via: ' || src, 'App booking ID: ' || b.external_ref,
      'Game: ' || initcap(coalesce(b.game, b.sport)) || coalesce(' · ' || b.size, '') || ' · ' || b.court,
      'When: ' || to_char(b.start_ts, 'Dy DD Mon YYYY, HH12:MI AM') || ' to ' || to_char(b.end_ts, 'HH12:MI AM'),
      'Amount: Rs ' || b.amount || ' · Paid: Rs ' || coalesce(b.amount_paid, 0) || ' · Payment: ' || b.payment_status,
      'Status: ' || b.status || coalesce(' (' || b.cancel_reason || ')', ''),
      'Players: ' || b.players, 'Notes: ' || b.special_requests))));
end $$;
revoke all on function public._zoho_sync_booking(uuid) from public, anon, authenticated;

drop trigger if exists trg_zoho on public.bookings;
create trigger trg_zoho after insert or update on public.bookings for each row execute function public._zoho_trg();

create or replace function public._zoho_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end; o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
begin
  begin
    if tg_table_name = 'leads' then
      perform public._zoho_enqueue('lead', n->>'id');
    elsif tg_table_name = 'students' then
      perform public._zoho_enqueue('deal', n->>'id');
    elsif tg_table_name = 'student_guardians' then
      perform public._zoho_enqueue('contact', n->>'email');
      perform public._zoho_enqueue('contact', o->>'email');
      perform public._zoho_enqueue('deal', coalesce(n->>'student_id', o->>'student_id'));
    elsif tg_table_name = 'bookings' then
      if n->>'status' in ('confirmed', 'cancelled') or exists (select 1 from public.zoho_links where entity = 'booking' and local_key = n->>'id') then
        perform public._zoho_enqueue('booking', n->>'id');
      end if;
    elsif tg_table_name = 'fee_invoices' then
      if o is null or (n - 'zoho_invoice_no') <> (o - 'zoho_invoice_no') then
        perform public._zoho_enqueue('deal', n->>'student_id');
        if (select books_org_id from public.zoho_config where id = 1) is not null then
          perform public._zoho_enqueue('invoice', n->>'id');
        end if;
      end if;
    end if;
  exception when others then raise warning 'zoho enqueue skipped: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function public.zoho_sync(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; done int := 0; failed int := 0;
begin
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then return jsonb_build_object('sent', 0, 'failed', 0); end if;
  if not pg_try_advisory_xact_lock(hashtext('mfc-zoho-sync')) then return jsonb_build_object('sent', 0, 'failed', 0, 'busy', true); end if;
  for q in select * from public.zoho_queue where attempts < 5
           order by case entity when 'contact' then 1 when 'deal' then 2 when 'invoice' then 3 when 'booking' then 4 else 5 end, queued_at limit greatest(1, least(p_limit, 200)) loop
    begin
      case q.entity
        when 'lead'    then perform public._zoho_sync_lead(q.local_key::uuid);
        when 'contact' then perform public._zoho_sync_contact(q.local_key);
        when 'deal'    then perform public._zoho_sync_deal(q.local_key::uuid);
        when 'invoice' then perform public._books_sync_invoice(q.local_key::uuid);
        when 'booking' then perform public._zoho_sync_booking(q.local_key::uuid);
      end case;
      delete from public.zoho_queue where entity = q.entity and local_key = q.local_key and queued_at = q.queued_at;
      done := done + 1;
    exception when others then
      update public.zoho_queue set attempts = attempts + 1, last_error = left(sqlerrm, 300) where entity = q.entity and local_key = q.local_key;
      update public.zoho_config set last_error = left(sqlerrm, 300) where id = 1;
      failed := failed + 1;
      exit when sqlerrm like 'ZOHO_AUTH%' or sqlerrm like 'ZOHO_NOT_CONNECTED%';
    end;
  end loop;
  update public.zoho_config set last_sync_at = now(), last_error = case when failed = 0 then null else last_error end where id = 1;
  return jsonb_build_object('sent', done, 'failed', failed);
end $$;

create or replace function public.zoho_status() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1);
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object(
    'connected', c.enabled and public._zoho_secret('zoho_refresh_token') is not null,
    'org_id', c.org_id, 'org_name', c.org_name, 'connected_at', c.connected_at,
    'books_org_id', c.books_org_id, 'books_org_name', c.books_org_name,
    'last_sync_at', c.last_sync_at, 'last_error', c.last_error,
    'http_ready', to_regprocedure('extensions.http(extensions.http_request)') is not null,
    'waiting', (select count(*) from public.zoho_queue where attempts < 5),
    'failed', (select count(*) from public.zoho_queue where attempts >= 5),
    'failures', coalesce((select jsonb_agg(jsonb_build_object('entity', entity, 'error', last_error) order by queued_at desc)
                          from (select * from public.zoho_queue where attempts > 0 order by queued_at desc limit 5) x), '[]'),
    'linked', jsonb_build_object(
      'leads', (select count(*) from public.zoho_links where entity = 'lead'),
      'accounts', (select count(*) from public.zoho_links where entity = 'account'),
      'contacts', (select count(*) from public.zoho_links where entity = 'contact'),
      'deals', (select count(*) from public.zoho_links where entity = 'deal'),
      'bookings', (select count(*) from public.zoho_links where entity = 'booking'),
      'invoices', (select count(*) from public.zoho_links where entity = 'books_invoice'),
      'payments', (select count(*) from public.zoho_links where entity = 'books_payment')));
end $$;

create or replace function public.zoho_copy_all() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  perform public._zoho_enqueue('lead', id::text) from public.leads;
  perform public._zoho_enqueue('contact', email) from (select distinct email from public.student_guardians) g;
  perform public._zoho_enqueue('deal', id::text) from public.students;
  perform public._zoho_enqueue('booking', id::text) from public.bookings where status = 'confirmed' or (status = 'cancelled' and paid_at is not null);
  if (select books_org_id from public.zoho_config where id = 1) is not null then
    perform public._zoho_enqueue('invoice', id::text) from public.fee_invoices where status <> 'cancelled';
  end if;
  return public.zoho_status();
end $$;

revoke all on function public.zoho_sync(int) from public, anon, authenticated;
revoke all on function public.zoho_status() from public, anon;
grant execute on function public.zoho_status() to authenticated;
revoke all on function public.zoho_copy_all() from public, anon;
grant execute on function public.zoho_copy_all() to authenticated;


-- ================= 023_trial_leads.sql =================
-- 023: free-trial requests stand out in Zoho Leads (user, 22 Dec 2026).
--   The "free trial" form (Academy -> register, all "Book a free trial" buttons) and enquiries with the subject
--   "Free trial session" already reach Zoho Leads; now their Company reads "Free trial request" and the
--   description starts with FREE TRIAL REQUESTED, so they can be filtered. Re-sends existing ones once.
-- Run after 022. Safe to run again.

create or replace function public._zoho_sync_lead(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.leads; nm text;
begin
  select * into l from public.leads where id = p_id;
  if not found then return null; end if;
  nm := coalesce(l.parent_name, l.name);
  return public._zoho_save('lead', p_id::text, 'Leads', public._jclean(jsonb_build_object(
    'Last_Name', left(nm, 80),
    'Company', case when l.kind = 'job' then 'Coach application'
                    when l.wants_trial or coalesce(l.subject, '') ilike '%trial%' then 'Free trial request'
                    when l.kind = 'registration' then 'Academy registration' else 'Website enquiry' end,
    'Designation', case l.kind when 'job' then left(l.role, 100) end,
    'Email', l.email, 'Phone', l.phone, 'Mobile', coalesce(l.whatsapp, l.phone),
    'Lead_Status', case l.status when 'new' then 'Not Contacted' when 'contacted' then 'Contacted'
                                 when 'trial' then 'Contact in Future' when 'joined' then 'Pre-Qualified' else 'Lost Lead' end,
    'Description', concat_ws(E'\n',
      case when l.wants_trial or coalesce(l.subject, '') ilike '%trial%' then 'FREE TRIAL REQUESTED' end,
      'Ref: ' || l.ref || ' (' || case l.kind when 'job' then 'coach application' when 'registration' then 'academy registration' else 'enquiry' end || ')',
      'Status on website: ' || l.status,
      case when l.kind = 'registration' then 'Player: ' || l.name end,
      'Programme: ' || l.program, 'Batch: ' || l.plan,
      'Date of birth: ' || to_char(l.dob, 'DD Mon YYYY'), 'Gender: ' || l.gender,
      case when l.wants_trial then 'Wants a free trial' end,
      'Role: ' || l.role,
      'Licence: ' || (l.details->>'licence'), 'Experience: ' || (l.details->>'experience') || ' years', 'Area: ' || (l.details->>'area'),
      case when l.resume_path is not null then 'CV uploaded (open it in the website admin)' end,
      'Subject: ' || l.subject, 'Message: ' || l.message,
      'Received: ' || to_char(l.created_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH12:MI AM')))));
end $$;
revoke all on function public._zoho_sync_lead(uuid) from public, anon, authenticated;

-- update the trial leads already in Zoho
select public._zoho_enqueue('lead', id::text) from public.leads where wants_trial or coalesce(subject, '') ilike '%trial%';


-- ================= 024_books_due_date.sql =================
-- 024: Books refused invoices raised after their due date ("Due date should be after invoice date",
-- e.g. a December invoice made on 22 Dec with due date 10 Dec). The Books due date is now never
-- earlier than the invoice date. Safe to re-run. Failed invoices are retried straight away.

-- one website invoice -> Books (create / update while unpaid / payment / void)
create or replace function public._books_sync_invoice(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.fee_invoices; s public.students; par text; cust text; bid text; bno text; j jsonb; body jsonb; amt numeric; mode text;
begin
  select * into f from public.fee_invoices where id = p_id;
  if not found then return null; end if;
  select * into s from public.students where id = f.student_id;
  bid := (select zoho_id from public.zoho_links where entity = 'books_invoice' and local_key = p_id::text);

  if bid is null then
    if f.status = 'cancelled' then return null; end if;                    -- never reached Books: nothing to do
    if f.zoho_invoice_no is not null then return null; end if;             -- already put in Books by hand
    select sg.email into par from public.student_guardians sg where sg.student_id = f.student_id order by sg.created_at limit 1;
    if par is null then raise exception 'ZOHO_BOOKS: % has no parent email, so there is no Books customer', s.name; end if;
    cust := public._books_customer(par);
  end if;

  body := jsonb_build_object(
    'reference_number', f.number,
    'date', to_char(f.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
    'due_date', to_char(greatest(coalesce(f.due_date, (f.created_at at time zone 'Asia/Kolkata')::date), (f.created_at at time zone 'Asia/Kolkata')::date), 'YYYY-MM-DD'),  -- Books refuses a due date before the invoice date
    'line_items', jsonb_build_array(jsonb_build_object(
        'item_id', public._books_item(), 'name', 'Academy monthly fee',
        'description', f.description || ' – ' || s.name || ' (' || to_char(f.period_month, 'Mon YYYY') || ')',
        'rate', f.amount, 'quantity', 1)),
    'notes', 'Student: ' || s.name || '. Website invoice ' || f.number || '.',
    'terms', 'No GST: Marina FC is not registered under GST.');

  if bid is null then
    j := public._books_call('POST', '/invoices', body || jsonb_build_object('customer_id', cust));
    bid := j #>> '{invoice,invoice_id}'; bno := j #>> '{invoice,invoice_number}';
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_invoice', p_id::text, bid)
      on conflict (entity, local_key) do update set zoho_id = excluded.zoho_id, synced_at = now();
    perform public._books_call('POST', '/invoices/' || bid || '/status/sent');
    update public.fee_invoices set zoho_invoice_no = bno where id = p_id and zoho_invoice_no is distinct from bno;
  elsif f.status = 'unpaid' and not exists (select 1 from public.zoho_links where entity in ('books_payment', 'books_void') and local_key = p_id::text) then
    perform public._books_call('PUT', '/invoices/' || bid, body);           -- amount or text changed before payment
  end if;

  if f.status = 'paid' and not exists (select 1 from public.zoho_links where entity = 'books_payment' and local_key = p_id::text) then
    cust := coalesce(cust, (select l.zoho_id from public.student_guardians sg join public.zoho_links l on l.entity = 'books_contact' and l.local_key = sg.email
                             where sg.student_id = f.student_id order by sg.created_at limit 1));
    if cust is null then
      j := public._books_call('GET', '/invoices/' || bid);
      cust := j #>> '{invoice,customer_id}';
    end if;
    amt := f.total;
    mode := case f.paid_via when 'cash' then 'cash' when 'card' then 'creditcard' else 'banktransfer' end;
    j := public._books_call('POST', '/customerpayments', public._jclean(jsonb_build_object(
      'customer_id', cust, 'payment_mode', mode, 'amount', amt,
      'date', to_char(coalesce(f.paid_at, now()) at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
      'reference_number', left(coalesce(f.payment_ref, f.number), 50),
      'description', 'Paid via ' || coalesce(f.paid_via, 'website') || ' for ' || f.number,
      'invoices', jsonb_build_array(jsonb_build_object('invoice_id', bid, 'amount_applied', amt)))));
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_payment', p_id::text, coalesce(j #>> '{payment,payment_id}', 'done'))
      on conflict (entity, local_key) do nothing;
  end if;

  if f.status = 'cancelled' and not exists (select 1 from public.zoho_links where entity = 'books_void' and local_key = p_id::text) then
    perform public._books_call('POST', '/invoices/' || bid || '/status/void');
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_void', p_id::text, bid) on conflict (entity, local_key) do nothing;
  end if;
  return bid;
end $$;
revoke all on function public._books_sync_invoice(uuid) from public, anon, authenticated;

update public.zoho_queue set attempts = 0, last_error = null where entity = 'invoice' and attempts > 0;


-- ================= 025_refunds.sql =================
-- 025: REFUNDS FROM THE ADMIN (22 Dec 2026)
--   Admin → Bookings / Fees gets a Refund button (owner only, because money leaves the club).
--   • It suggests an amount from the refund rules (admin can change it, never above what was paid):
--       turf booking cancelled 24h+ before start → the advance back (court settings: cutoff hours + refund %);
--       later than that → nothing; pickleball advance → nothing (reschedule instead);
--       no-show after a final reschedule → nothing; paid after the hold ran out → everything back;
--       academy fee → everything back before the month starts, nothing once it has started.
--   • Paid online through Razorpay → the refund is sent through Razorpay to the SAME card / UPI / bank.
--     Paid in cash, UPI to the club, bank or on another app → it is only recorded (you hand the money back).
--   • A refunded booking is cancelled (slot freed). A fee refund is also recorded in Zoho Books against
--     the payment. Customers and parents see "Refunded ₹x".
-- Run after 024. Safe to run again.

create table if not exists public.refunds (
  id                  uuid primary key default gen_random_uuid(),
  booking_id          uuid references public.bookings (id) on delete cascade,
  invoice_id          uuid references public.fee_invoices (id) on delete cascade,
  amount              numeric(10,2) not null check (amount > 0),
  via                 text not null check (via in ('original', 'cash', 'upi', 'bank', 'app')),
  provider_payment_id text,
  provider_refund_id  text,
  status              text not null default 'done' check (status in ('done', 'failed')),
  reason              text,
  created_by          uuid default auth.uid(),
  created_at          timestamptz not null default now(),
  constraint refunds_target check (num_nonnulls(booking_id, invoice_id) = 1)
);
create index if not exists refunds_booking_idx on public.refunds (booking_id);
create index if not exists refunds_invoice_idx on public.refunds (invoice_id);
alter table public.refunds enable row level security;
revoke all on public.refunds from anon, authenticated;

alter table public.bookings add column if not exists refunded_at timestamptz;
alter table public.fee_invoices add column if not exists refund_amount numeric(10,2) not null default 0;
alter table public.fee_invoices add column if not exists refunded_at timestamptz;

alter table public.zoho_links drop constraint if exists zoho_links_entity_check;
alter table public.zoho_links add constraint zoho_links_entity_check
  check (entity in ('lead', 'account', 'contact', 'deal', 'customer', 'booking', 'books_contact', 'books_invoice', 'books_payment', 'books_void', 'books_refund'));

-- what can be refunded, and what the rules suggest
create or replace function public.admin_refund_quote(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; f public.fee_invoices; cfg public.court_settings; paid numeric; done numeric; lft numeric; sug numeric; rule text;
        t public.payment_transactions; at_ts timestamp; hrs numeric;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if p_kind = 'booking' then
    select * into b from public.bookings where id = p_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    paid := coalesce(b.amount_paid, 0);
    done := coalesce((select sum(amount) from public.refunds where booking_id = p_id and status = 'done'), 0);
    select * into t from public.payment_transactions where booking_id = p_id and status = 'paid' order by created_at desc limit 1;
    select * into cfg from public.court_settings where sport = b.sport;
    lft := greatest(paid - done, 0);
    at_ts := coalesce(b.cancelled_at at time zone 'Asia/Kolkata', public.ist_now());
    hrs := round(extract(epoch from (b.start_ts - at_ts)) / 3600.0, 1);
    if coalesce(b.source, 'website') <> 'website' then
      sug := 0; rule := 'Booked on another app: refund it in that app. Record it here only if you paid it back yourself.';
    elsif b.status = 'expired' or (b.payment_status = 'refund_due' and b.cancelled_at is null) then
      sug := lft; rule := 'The payment arrived after the slot hold ran out, so everything goes back.';
    elsif coalesce(b.no_show, false) then
      sug := 0; rule := 'Marked as no-show: the advance is not refunded.';
    elsif b.sport = 'pickleball' then
      sug := 0; rule := 'Pickleball advance is not refunded (customers can reschedule instead).';
    elsif hrs >= cfg.cancel_cutoff_hours then
      sug := round(lft * cfg.refund_percent / 100.0, 2);
      rule := format('%s %s hours before the start (%s or more): %s%% back.', case when b.cancelled_at is null then 'Cancelling now,' else 'Cancelled' end,
                     floor(hrs), cfg.cancel_cutoff_hours, cfg.refund_percent);
    else
      sug := 0; rule := format('%s %s hours before the start (less than %s): no refund.', case when b.cancelled_at is null then 'Cancelling now, only' else 'Cancelled only' end,
                     greatest(floor(hrs), 0), cfg.cancel_cutoff_hours);
    end if;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    select * into t from public.payment_transactions where invoice_id = p_id and status = 'paid' order by created_at desc limit 1;
    paid := case when f.status <> 'paid' then 0 when t.id is not null then t.amount_paise / 100.0 else f.total + coalesce(f.online_fee, 0) end;
    done := coalesce((select sum(amount) from public.refunds where invoice_id = p_id and status = 'done'), 0);
    lft := greatest(paid - done, 0);
    if (public.ist_now())::date < f.period_month then
      sug := lft; rule := 'The month has not started yet, so the full fee goes back.';
    else
      sug := 0; rule := 'Academy fees are not refunded once the month has started.';
    end if;
  else
    raise exception 'INVALID_INPUT';
  end if;
  return jsonb_build_object('paid', paid, 'refunded', done, 'left', lft, 'suggested', least(sug, lft), 'rule', rule,
    'online', (t.id is not null and t.provider = 'razorpay' and coalesce(t.provider_payment_id, '') like 'pay\_%'),
    'gateway', public.payment_mode() = 'razorpay',
    'method', t.method, 'owner', public.is_owner());
end $$;
revoke all on function public.admin_refund_quote(text, uuid) from public, anon;
grant execute on function public.admin_refund_quote(text, uuid) to authenticated;

-- give the money back (owner only)
create or replace function public.admin_refund(p_kind text, p_id uuid, p_amount numeric, p_via text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare q jsonb; b public.bookings; f public.fee_invoices; t public.payment_transactions; r jsonb; rid uuid; amt numeric := round(p_amount, 2);
        cap numeric; tot numeric;
begin
  if not public.is_owner() then raise exception 'NOT_ALLOWED'; end if;
  if p_via not in ('original', 'cash', 'upi', 'bank', 'app') then raise exception 'INVALID_INPUT'; end if;
  if amt is null or amt <= 0 then raise exception 'REFUND_AMOUNT'; end if;
  -- lock the row so two clicks can't refund twice
  if p_kind = 'booking' then select * into b from public.bookings where id = p_id for update;
  elsif p_kind = 'invoice' then select * into f from public.fee_invoices where id = p_id for update;
  else raise exception 'INVALID_INPUT'; end if;
  if not found then raise exception 'NOT_FOUND'; end if;
  q := public.admin_refund_quote(p_kind, p_id);
  if amt > (q->>'left')::numeric then raise exception 'REFUND_TOO_MUCH'; end if;

  if p_via = 'original' then
    if not (q->>'online')::boolean then raise exception 'REFUND_NOT_ONLINE'; end if;
    if not (q->>'gateway')::boolean then raise exception 'PAYMENT_GATEWAY: not set up'; end if;
    select * into t from public.payment_transactions
     where (booking_id = p_id or invoice_id = p_id) and status = 'paid' and provider = 'razorpay' order by created_at desc limit 1;
    cap := t.amount_paise / 100.0 - coalesce((select sum(amount) from public.refunds where provider_payment_id = t.provider_payment_id and status = 'done'), 0);
    if amt > cap then raise exception 'REFUND_TOO_MUCH'; end if;
    r := public._rzp_call('POST', '/payments/' || t.provider_payment_id || '/refund', jsonb_build_object(
           'amount', (amt * 100)::bigint, 'speed', 'normal',
           'notes', jsonb_build_object('for', coalesce(b.ref, f.number), 'reason', left(coalesce(p_reason, ''), 200))));
  end if;

  insert into public.refunds (booking_id, invoice_id, amount, via, provider_payment_id, provider_refund_id, reason)
  values (case when p_kind = 'booking' then p_id end, case when p_kind = 'invoice' then p_id end, amt, p_via,
          t.provider_payment_id, r->>'id', nullif(left(trim(coalesce(p_reason, '')), 300), ''))
  returning id into rid;

  if p_kind = 'booking' then
    tot := (select sum(amount) from public.refunds where booking_id = p_id and status = 'done');
    update public.bookings set
        status = case when status in ('pending', 'confirmed') then 'cancelled' else status end,
        cancelled_at = coalesce(cancelled_at, now()),
        cancel_reason = coalesce(cancel_reason, left(coalesce(nullif(trim(p_reason), ''), 'Refunded'), 300)),
        refund_amount = tot, refunded_at = now(), payment_status = 'refunded'
     where id = p_id;
    perform public._audit('booking.refund', 'booking', b.ref, jsonb_build_object('amount', amt, 'via', p_via, 'razorpay', r->>'id'));
    return jsonb_build_object('ok', true, 'amount', amt, 'via', p_via, 'refund_id', r->>'id', 'status', r->>'status');
  else
    tot := (select sum(amount) from public.refunds where invoice_id = p_id and status = 'done');
    update public.fee_invoices set refund_amount = tot, refunded_at = now() where id = p_id;
    perform public._audit('fees.refund', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'via', p_via, 'razorpay', r->>'id'));
    return jsonb_build_object('ok', true, 'amount', amt, 'via', p_via, 'refund_id', r->>'id', 'status', r->>'status');
  end if;
end $$;
revoke all on function public.admin_refund(text, uuid, numeric, text, text) from public, anon;
grant execute on function public.admin_refund(text, uuid, numeric, text, text) to authenticated;

-- cancelling a booking with an advance now flags it "refund due" with the amount the rules give
create or replace function public.admin_cancel_booking(p_id uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; q jsonb;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into b from public.bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status in ('cancelled', 'expired') then return public._booking_json(p_id); end if;
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = left(p_reason, 300) where id = p_id;
  if coalesce(b.amount_paid, 0) > 0 and coalesce(b.source, 'website') = 'website' and b.payment_status in ('paid', 'advance_paid') then
    q := public.admin_refund_quote('booking', p_id);
    update public.bookings set refund_amount = (q->>'suggested')::numeric,
           payment_status = case when (q->>'suggested')::numeric > 0 then 'refund_due' else payment_status end where id = p_id;
  end if;
  perform public._audit('booking.cancel', 'booking', b.ref, jsonb_build_object('reason', p_reason, 'refund_due', q->>'suggested'));
  return public._booking_json(p_id);
end $$;

-- Books: fee refunds follow the payment (same as 024, plus the refund step)
-- one website invoice -> Books (create / update while unpaid / payment / void)
create or replace function public._books_sync_invoice(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare rf record; pid text; f public.fee_invoices; s public.students; par text; cust text; bid text; bno text; j jsonb; body jsonb; amt numeric; mode text;
begin
  select * into f from public.fee_invoices where id = p_id;
  if not found then return null; end if;
  select * into s from public.students where id = f.student_id;
  bid := (select zoho_id from public.zoho_links where entity = 'books_invoice' and local_key = p_id::text);

  if bid is null then
    if f.status = 'cancelled' then return null; end if;                    -- never reached Books: nothing to do
    if f.zoho_invoice_no is not null then return null; end if;             -- already put in Books by hand
    select sg.email into par from public.student_guardians sg where sg.student_id = f.student_id order by sg.created_at limit 1;
    if par is null then raise exception 'ZOHO_BOOKS: % has no parent email, so there is no Books customer', s.name; end if;
    cust := public._books_customer(par);
  end if;

  body := jsonb_build_object(
    'reference_number', f.number,
    'date', to_char(f.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
    'due_date', to_char(greatest(coalesce(f.due_date, (f.created_at at time zone 'Asia/Kolkata')::date), (f.created_at at time zone 'Asia/Kolkata')::date), 'YYYY-MM-DD'),  -- Books refuses a due date before the invoice date
    'line_items', jsonb_build_array(jsonb_build_object(
        'item_id', public._books_item(), 'name', 'Academy monthly fee',
        'description', f.description || ' – ' || s.name || ' (' || to_char(f.period_month, 'Mon YYYY') || ')',
        'rate', f.amount, 'quantity', 1)),
    'notes', 'Student: ' || s.name || '. Website invoice ' || f.number || '.',
    'terms', 'No GST: Marina FC is not registered under GST.');

  if bid is null then
    j := public._books_call('POST', '/invoices', body || jsonb_build_object('customer_id', cust));
    bid := j #>> '{invoice,invoice_id}'; bno := j #>> '{invoice,invoice_number}';
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_invoice', p_id::text, bid)
      on conflict (entity, local_key) do update set zoho_id = excluded.zoho_id, synced_at = now();
    perform public._books_call('POST', '/invoices/' || bid || '/status/sent');
    update public.fee_invoices set zoho_invoice_no = bno where id = p_id and zoho_invoice_no is distinct from bno;
  elsif f.status = 'unpaid' and not exists (select 1 from public.zoho_links where entity in ('books_payment', 'books_void') and local_key = p_id::text) then
    perform public._books_call('PUT', '/invoices/' || bid, body);           -- amount or text changed before payment
  end if;

  if f.status = 'paid' and not exists (select 1 from public.zoho_links where entity = 'books_payment' and local_key = p_id::text) then
    cust := coalesce(cust, (select l.zoho_id from public.student_guardians sg join public.zoho_links l on l.entity = 'books_contact' and l.local_key = sg.email
                             where sg.student_id = f.student_id order by sg.created_at limit 1));
    if cust is null then
      j := public._books_call('GET', '/invoices/' || bid);
      cust := j #>> '{invoice,customer_id}';
    end if;
    amt := f.total;
    mode := case f.paid_via when 'cash' then 'cash' when 'card' then 'creditcard' else 'banktransfer' end;
    j := public._books_call('POST', '/customerpayments', public._jclean(jsonb_build_object(
      'customer_id', cust, 'payment_mode', mode, 'amount', amt,
      'date', to_char(coalesce(f.paid_at, now()) at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
      'reference_number', left(coalesce(f.payment_ref, f.number), 50),
      'description', 'Paid via ' || coalesce(f.paid_via, 'website') || ' for ' || f.number,
      'invoices', jsonb_build_array(jsonb_build_object('invoice_id', bid, 'amount_applied', amt)))));
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_payment', p_id::text, coalesce(j #>> '{payment,payment_id}', 'done'))
      on conflict (entity, local_key) do nothing;
  end if;

  if f.status = 'cancelled' and not exists (select 1 from public.zoho_links where entity = 'books_void' and local_key = p_id::text) then
    perform public._books_call('POST', '/invoices/' || bid || '/status/void');
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_void', p_id::text, bid) on conflict (entity, local_key) do nothing;
  end if;

  -- refunds recorded on the website -> refunds of the Books payment (needs the Books payment to exist)
  for rf in select * from public.refunds where invoice_id = p_id and status = 'done'
              and not exists (select 1 from public.zoho_links where entity = 'books_refund' and local_key = refunds.id::text) order by created_at loop
    pid := (select zoho_id from public.zoho_links where entity = 'books_payment' and local_key = p_id::text);
    if pid is null or pid = 'done' then raise exception 'ZOHO_BOOKS: the payment for % is not in Books yet, so the refund waits', f.number; end if;
    j := public._books_call('GET', '/customerpayments/' || pid);
    j := public._books_call('POST', '/customerpayments/' || pid || '/refunds', public._jclean(jsonb_build_object(
      'date', to_char(rf.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
      'refund_mode', case rf.via when 'cash' then 'cash' when 'original' then coalesce(nullif(j #>> '{payment,payment_mode}', ''), 'banktransfer') else 'banktransfer' end,
      'amount', rf.amount,
      'from_account_id', j #>> '{payment,account_id}',
      'reference_number', left(coalesce(rf.provider_refund_id, f.number), 50),
      'description', 'Refund for ' || f.number || coalesce(': ' || rf.reason, ''))));
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_refund', rf.id::text, coalesce(j #>> '{payment_refund,payment_refund_id}', 'done'))
      on conflict (entity, local_key) do nothing;
  end loop;
  return bid;
end $$;
revoke all on function public._books_sync_invoice(uuid) from public, anon, authenticated;


-- ================= 026_service_charge_channels.sql =================
-- =====================================================================================
-- 026: 2% ONLINE SERVICE CHARGE (turf advance + academy fees), VENUE NAME, OFFER DATE,
--      TWO-WAY SLOT SYNC WITH OTHER BOOKING APPS (webhook out, authenticated hook in)
-- =====================================================================================

-- ---------- venue name, offer end date ----------
update public.business_settings set legal_name = 'Marina FC - Marina Arena Mugalivakkam' where id = 1 and legal_name = 'Marina Football Club';
alter table public.business_settings alter column legal_name set default 'Marina FC - Marina Arena Mugalivakkam';
update public.offers set ends_on = date '2026-12-30' where label = 'Inaugural offer' and ends_on = date '2027-01-19';

-- ---------- online service charge: a plain % of what is paid online (2% = Rs 70 on Rs 3,500) ----------
update public.business_settings set online_fee_percent = 2 where id = 1;
create or replace function public.online_fee_for(p_amount numeric) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select case when coalesce(bs.online_fee_percent, 0) <= 0 or coalesce(p_amount, 0) <= 0 then 0
              else round(p_amount * bs.online_fee_percent / 100.0, 2) end
    from public.business_settings bs where bs.id = 1
$$;
grant execute on function public.online_fee_for(numeric) to anon, authenticated;

alter table public.bookings             add column if not exists service_charge numeric(10,2) not null default 0;
alter table public.payment_transactions add column if not exists service_charge numeric(10,2) not null default 0;

-- every booking read (customer, admin, receipt) now also carries the service charge that was paid
do $$ begin
  if to_regprocedure('public._booking_json_core(uuid)') is null then
    alter function public._booking_json(uuid) rename to _booking_json_core;
  end if;
end $$;
create or replace function public._booking_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public._booking_json_core(p_id) || jsonb_build_object('service_charge', coalesce((select service_charge from public.bookings where id = p_id), 0))
$$;
revoke all on function public._booking_json(uuid) from public, anon, authenticated;
revoke all on function public._booking_json_core(uuid) from public, anon, authenticated;

create or replace function public._pay_apply(p_tx uuid, p_payment_id text, p_method text, p_signature text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.payment_transactions; b public.bookings; f public.fee_invoices; amt numeric; chg numeric;
begin
  select * into t from public.payment_transactions where id = p_tx for update;
  if t.status = 'paid' then return; end if;
  update public.payment_transactions set status = 'paid', provider_payment_id = p_payment_id, signature = coalesce(p_signature, signature),
         method = coalesce(p_method, method), updated_at = now() where id = p_tx;
  amt := t.amount_paise / 100.0; chg := coalesce(t.service_charge, 0);
  if t.booking_id is not null then
    select * into b from public.bookings where id = t.booking_id for update;
    if b.status = 'pending' or (b.status = 'confirmed' and b.amount_paid = 0) then
      update public.bookings set status = 'confirmed', hold_expires_at = null, paid_at = now(), amount_paid = amount_paid + (amt - chg), service_charge = chg,
             payment_status = case when amount_paid + (amt - chg) >= amount then 'paid' else 'advance_paid' end where id = b.id;
      perform public._audit('booking.advance_paid', 'booking', b.ref, jsonb_build_object('amount', amt, 'service_charge', chg, 'payment', p_payment_id, 'method', p_method));
    else
      -- the hold ran out (or it was cancelled) before the money arrived: keep the money on record for a refund
      update public.bookings set payment_status = 'refund_due', amount_paid = amount_paid + amt where id = b.id;
      perform public._audit('booking.paid_after_expiry', 'booking', b.ref, jsonb_build_object('amount', amt, 'payment', p_payment_id));
    end if;
  else
    select * into f from public.fee_invoices where id = t.invoice_id for update;
    if f.status = 'unpaid' then
      update public.fee_invoices set status = 'paid', paid_at = now(), paid_via = 'online', payment_ref = p_payment_id, online_fee = greatest(amt - f.total, 0) where id = f.id;
      perform public._audit('fees.paid_online', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'payment', p_payment_id, 'method', p_method));
    else
      perform public._audit('fees.paid_twice', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'payment', p_payment_id));
    end if;
  end if;
end $$;
revoke all on function public._pay_apply(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.pay_start(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); b public.bookings; cu public.customers; f public.fee_invoices; g public.student_guardians;
        amt numeric; chg numeric := 0; rcpt text; descr text; nm text; em text; ph text; o jsonb; hold int;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if public.payment_mode() <> 'razorpay' then raise exception 'PAYMENT_MODE'; end if;
  if not public.check_rate_limit('pay:' || uid::text, 20, 3600) then raise exception 'TOO_MANY_REQUESTS'; end if;
  if p_kind = 'booking' then
    perform public.release_expired_holds();
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.status = 'confirmed' and b.amount_paid > 0 then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
    select * into cu from public.customers where id = b.customer_id;
    chg := public.online_fee_for(b.advance_amount); amt := b.advance_amount + chg; rcpt := b.ref; descr := 'Advance for booking ' || b.ref; nm := cu.name; em := cu.email; ph := cu.phone;
    -- keep the slot while the customer is in Razorpay (max 15 minutes past the normal hold)
    select hold_minutes into hold from public.court_settings where sport = b.sport;
    update public.bookings set hold_expires_at = least(greatest(hold_expires_at, now() + interval '8 minutes'), b.created_at + make_interval(mins => coalesce(hold, 10) + 15))
     where id = b.id;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found or not public.is_guardian_of(f.student_id) then raise exception 'NOT_FOUND'; end if;
    if f.status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
    select sg.* into g from public.student_guardians sg where sg.student_id = f.student_id and sg.email = public._my_email() limit 1;
    chg := public.online_fee_for(f.total);
    amt := f.total + chg; rcpt := f.number; descr := 'Academy fee ' || f.number; nm := g.name; em := g.email; ph := g.phone;
  else
    raise exception 'INVALID_INPUT';
  end if;
  if amt is null or amt < 1 then raise exception 'INVALID_STATE'; end if;
  perform public._sync_pay_mode();                                  -- demo checkout switches off from here on

  o := public._rzp_call('POST', '/orders', jsonb_build_object('amount', round(amt * 100)::bigint, 'currency', 'INR', 'receipt', left(rcpt, 40),
         'notes', jsonb_build_object('kind', p_kind, 'ref', rcpt, 'online_charge', chg)));
  insert into public.payment_transactions (booking_id, invoice_id, user_id, provider, provider_order_id, amount_paise, service_charge, status, raw)
  values (case when p_kind = 'booking' then p_id end, case when p_kind = 'invoice' then p_id end, uid, 'razorpay', o ->> 'id', round(amt * 100)::bigint, chg, 'created', o);
  return jsonb_build_object('key_id', (select razorpay_key_id from public.payment_config where id = 1), 'order_id', o ->> 'id',
    'amount', round(amt * 100)::bigint, 'online_charge', chg, 'currency', 'INR', 'description', descr,
    'prefill', jsonb_build_object('name', coalesce(nm, ''), 'email', coalesce(em, ''), 'contact', coalesce(ph, '')));
end $$;
revoke all on function public.pay_start(text, uuid) from public, anon;
grant execute on function public.pay_start(text, uuid) to authenticated;

-- what can be refunded, and what the rules suggest
create or replace function public.admin_refund_quote(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; f public.fee_invoices; cfg public.court_settings; paid numeric; sc numeric := 0; lft_adv numeric := 0; done numeric; lft numeric; sug numeric; rule text;
        t public.payment_transactions; at_ts timestamp; hrs numeric;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if p_kind = 'booking' then
    select * into b from public.bookings where id = p_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    paid := coalesce(b.amount_paid, 0);
    done := coalesce((select sum(amount) from public.refunds where booking_id = p_id and status = 'done'), 0);
    select * into t from public.payment_transactions where booking_id = p_id and status = 'paid' order by created_at desc limit 1;
    select * into cfg from public.court_settings where sport = b.sport;
    sc := coalesce(b.service_charge, 0);                       -- the 2% online service charge can be given back too, but is never part of the suggestion
    lft_adv := greatest(paid - done, 0); paid := paid + sc; lft := greatest(paid - done, 0);
    at_ts := coalesce(b.cancelled_at at time zone 'Asia/Kolkata', public.ist_now());
    hrs := round(extract(epoch from (b.start_ts - at_ts)) / 3600.0, 1);
    if coalesce(b.source, 'website') <> 'website' then
      sug := 0; rule := 'Booked on another app: refund it in that app. Record it here only if you paid it back yourself.';
    elsif b.status = 'expired' or (b.payment_status = 'refund_due' and b.cancelled_at is null) then
      sug := lft; rule := 'The payment arrived after the slot hold ran out, so everything goes back.';
    elsif coalesce(b.no_show, false) then
      sug := 0; rule := 'Marked as no-show: the advance is not refunded.';
    elsif b.sport = 'pickleball' then
      sug := 0; rule := 'Pickleball advance is not refunded (customers can reschedule instead).';
    elsif hrs >= cfg.cancel_cutoff_hours then
      sug := round(lft_adv * cfg.refund_percent / 100.0, 2);
      rule := format('%s %s hours before the start (%s or more): %s%% back.', case when b.cancelled_at is null then 'Cancelling now,' else 'Cancelled' end,
                     floor(hrs), cfg.cancel_cutoff_hours, cfg.refund_percent);
    else
      sug := 0; rule := format('%s %s hours before the start (less than %s): no refund.', case when b.cancelled_at is null then 'Cancelling now, only' else 'Cancelled only' end,
                     greatest(floor(hrs), 0), cfg.cancel_cutoff_hours);
    end if;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    select * into t from public.payment_transactions where invoice_id = p_id and status = 'paid' order by created_at desc limit 1;
    paid := case when f.status <> 'paid' then 0 when t.id is not null then t.amount_paise / 100.0 else f.total + coalesce(f.online_fee, 0) end;
    done := coalesce((select sum(amount) from public.refunds where invoice_id = p_id and status = 'done'), 0);
    lft := greatest(paid - done, 0);
    if (public.ist_now())::date < f.period_month then
      sug := lft; rule := 'The month has not started yet, so the full fee goes back.';
    else
      sug := 0; rule := 'Academy fees are not refunded once the month has started.';
    end if;
  else
    raise exception 'INVALID_INPUT';
  end if;
  return jsonb_build_object('paid', paid, 'refunded', done, 'left', lft, 'suggested', least(sug, lft), 'rule', rule,
    'online', (t.id is not null and t.provider = 'razorpay' and coalesce(t.provider_payment_id, '') like 'pay\_%'),
    'gateway', public.payment_mode() = 'razorpay',
    'method', t.method, 'owner', public.is_owner());
end $$;
revoke all on function public.admin_refund_quote(text, uuid) from public, anon;
grant execute on function public.admin_refund_quote(text, uuid) to authenticated;
-- =====================================================================================
-- Slot sync with the other apps (Playo, District, TurfTown, Kredam ...)
--   OUT: every slot taken / released on this site (booking, hold, cancel, reschedule, admin block) is queued and
--        POSTed as signed JSON to the webhook URL set in Admin -> Settings -> Other apps.
--   IN : the other apps (or Kredam) call  rpc/channel_ingest  with the shared secret; their bookings block the slot here.
-- =====================================================================================
create table if not exists public.channel_config (
  id           int primary key default 1 check (id = 1),
  enabled      boolean not null default false,
  webhook_url  text,
  last_sync_at timestamptz,
  last_error   text
);
insert into public.channel_config (id) values (1) on conflict do nothing;
alter table public.channel_config enable row level security;
revoke all on public.channel_config from anon, authenticated;
grant all on public.channel_config to service_role;

create table if not exists public.channel_events (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event      text not null check (event in ('slot.taken', 'slot.released', 'slot.conflict')),
  origin     text not null,
  ref        text,
  payload    jsonb not null,
  status     text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts   int not null default 0,
  last_error text,
  sent_at    timestamptz
);
create index if not exists channel_events_todo_idx on public.channel_events (status, id);
alter table public.channel_events enable row level security;
revoke all on public.channel_events from anon, authenticated;
grant all on public.channel_events to service_role;

alter table public.blocked_slots add column if not exists source text;
alter table public.blocked_slots add column if not exists external_ref text;
create unique index if not exists blocked_slots_external_uq on public.blocked_slots (source, external_ref) where external_ref is not null;

create or replace function public._ch_secret() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare s text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into s using 'channel_secret';
  return s;
end $$;
revoke all on function public._ch_secret() from public, anon, authenticated;

-- the JSON every other app gets about a slot
create or replace function public._ch_payload(p_event text, p_origin text, p_ref text, p_sport text, p_court uuid, p_start timestamp, p_end timestamp, p_note text default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('event', p_event, 'origin', p_origin, 'ref', p_ref, 'sport', p_sport,
           'court', c.slug, 'court_name', c.name, 'size', c.size,
           'start', to_char(p_start, 'YYYY-MM-DD"T"HH24:MI:SS') || '+05:30', 'end', to_char(p_end, 'YYYY-MM-DD"T"HH24:MI:SS') || '+05:30',
           'note', p_note, 'at', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    from (select 1) x left join public.courts c on c.id = p_court
$$;
revoke all on function public._ch_payload(text, text, text, text, uuid, timestamp, timestamp, text) from public, anon, authenticated;

create or replace function public._ch_enqueue(p_event text, p_origin text, p_ref text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce((select enabled from public.channel_config where id = 1), false) then
    insert into public.channel_events (event, origin, ref, payload) values (p_event, p_origin, p_ref, p_payload);
  end if;
end $$;
revoke all on function public._ch_enqueue(text, text, text, jsonb) from public, anon, authenticated;

create or replace function public._ch_trg_booking() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare a_new boolean := new.status in ('pending', 'confirmed'); a_old boolean := tg_op = 'UPDATE' and old.status in ('pending', 'confirmed'); moved boolean := false;
begin
  begin
    if tg_op = 'UPDATE' then moved := new.start_ts is distinct from old.start_ts or new.end_ts is distinct from old.end_ts or new.court_id is distinct from old.court_id; end if;
    if a_old and (not a_new or moved) then
      perform public._ch_enqueue('slot.released', coalesce(old.source, 'website'), old.ref, public._ch_payload('slot.released', coalesce(old.source, 'website'), old.ref, old.sport, old.court_id, old.start_ts, old.end_ts, 'booking'));
    end if;
    if a_new and (not a_old or moved) then
      perform public._ch_enqueue('slot.taken', coalesce(new.source, 'website'), new.ref, public._ch_payload('slot.taken', coalesce(new.source, 'website'), new.ref, new.sport, new.court_id, new.start_ts, new.end_ts, 'booking'));
    end if;
  exception when others then null;     -- syncing must never stop a booking
  end;
  return new;
end $$;
drop trigger if exists trg_ch_booking on public.bookings;
create trigger trg_ch_booking after insert or update on public.bookings for each row execute function public._ch_trg_booking();

create or replace function public._ch_trg_block() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.blocked_slots := case when tg_op = 'DELETE' then old else new end; ev text := case when tg_op = 'DELETE' then 'slot.released' else 'slot.taken' end;
        org text := coalesce(r.source, 'admin-block'); rf text := coalesce(r.external_ref, r.id::text);
begin
  begin
    perform public._ch_enqueue(ev, org, rf, public._ch_payload(ev, org, rf, r.sport, r.court_id, r.start_ts, r.end_ts, r.reason));
  exception when others then null;
  end;
  return r;
end $$;
drop trigger if exists trg_ch_block_ins on public.blocked_slots;
drop trigger if exists trg_ch_block_del on public.blocked_slots;
create trigger trg_ch_block_ins after insert on public.blocked_slots for each row execute function public._ch_trg_block();
create trigger trg_ch_block_del after delete on public.blocked_slots for each row execute function public._ch_trg_block();

-- send what is waiting, oldest first; stop at the first failure so the order stays right
create or replace function public.channel_flush(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare cfg public.channel_config; e record; sec text := public._ch_secret(); body text; r record; done int := 0; failed int := 0;
begin
  select * into cfg from public.channel_config where id = 1;
  if not cfg.enabled or cfg.webhook_url is null then return jsonb_build_object('sent', 0, 'failed', 0); end if;
  if not pg_try_advisory_xact_lock(hashtext('mfc-channel-flush')) then return jsonb_build_object('sent', 0, 'failed', 0, 'busy', true); end if;
  for e in select * from public.channel_events where status = 'pending' or (status = 'failed' and attempts < 5) order by id limit greatest(1, least(p_limit, 200)) loop
    begin
      if sec is null then raise exception 'CHANNEL_NOT_SET: no shared secret saved'; end if;
      body := (jsonb_build_object('id', e.id) || e.payload)::text;
      begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000'); exception when others then null; end;
      select * into r from extensions.http((
        'POST', cfg.webhook_url,
        array[extensions.http_header('X-MFC-Signature', encode(extensions.hmac(convert_to(body, 'UTF8'), convert_to(sec, 'UTF8'), 'sha256'), 'hex')),
              extensions.http_header('X-MFC-Event-Id', e.id::text), extensions.http_header('X-MFC-Event', e.event)],
        'application/json', body)::extensions.http_request);
      if r.status not between 200 and 299 then raise exception 'webhook answered %', r.status; end if;
      update public.channel_events set status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = null where id = e.id;
      done := done + 1;
    exception when others then
      update public.channel_events set status = 'failed', attempts = attempts + 1, last_error = left(sqlerrm, 300) where id = e.id;
      update public.channel_config set last_error = left(sqlerrm, 300) where id = 1;
      failed := failed + 1;
      exit;
    end;
  end loop;
  update public.channel_config set last_sync_at = now(), last_error = case when failed = 0 then null else last_error end where id = 1;
  return jsonb_build_object('sent', done, 'failed', failed);
end $$;
revoke all on function public.channel_flush(int) from public, anon, authenticated;

create or replace function public.channel_status() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.channel_config;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into c from public.channel_config where id = 1;
  return jsonb_build_object('enabled', c.enabled, 'webhook_url', c.webhook_url, 'secret_set', public._ch_secret() is not null,
    'last_sync_at', c.last_sync_at, 'last_error', c.last_error, 'owner', public.is_owner(),
    'pending', (select count(*) from public.channel_events where status = 'pending'),
    'failed', (select count(*) from public.channel_events where status = 'failed'),
    'sent', (select count(*) from public.channel_events where status = 'sent'),
    'recent', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
        select id, created_at, event, origin, ref, status, attempts, last_error, payload->>'start' as start, payload->>'court_name' as court
          from public.channel_events order by id desc limit 12) x), '[]'::jsonb));
end $$;
revoke all on function public.channel_status() from public, anon;
grant execute on function public.channel_status() to authenticated;

create or replace function public.channel_save(p_enabled boolean, p_url text, p_secret text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid; u text := nullif(trim(coalesce(p_url, '')), '');
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  if u is not null and u !~* '^https://[^\s]+$' then raise exception 'INVALID_INPUT: the webhook address must start with https://'; end if;
  if p_secret is not null and length(trim(p_secret)) > 0 then
    if length(trim(p_secret)) < 16 then raise exception 'INVALID_INPUT: the shared secret needs at least 16 characters'; end if;
    execute 'select id from vault.secrets where name = $1 order by created_at desc limit 1' into sid using 'channel_secret';
    if sid is null then perform vault.create_secret(trim(p_secret), 'channel_secret'); else perform vault.update_secret(sid, trim(p_secret)); end if;
  end if;
  if p_enabled and (u is null or public._ch_secret() is null) then raise exception 'INVALID_INPUT: save the webhook address and a shared secret before turning sync on'; end if;
  update public.channel_config set enabled = p_enabled, webhook_url = u where id = 1;
  perform public._audit('channel.save', 'channel_config', '1', jsonb_build_object('enabled', p_enabled));
  return public.channel_status();
end $$;
revoke all on function public.channel_save(boolean, text, text) from public, anon;
grant execute on function public.channel_save(boolean, text, text) to authenticated;

create or replace function public.channel_sync_now() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.channel_events set attempts = 0 where status = 'failed';
  perform public.channel_flush(100);
  return public.channel_status();
end $$;
revoke all on function public.channel_sync_now() from public, anon;
grant execute on function public.channel_sync_now() to authenticated;

-- IN: another app (or Kredam) tells us a slot is taken / free. Body:
--   {"action":"taken"|"released","source":"playo|district|turftown|hudle|kredam|other","external_ref":"their booking id",
--    "sport":"football|pickleball","court":"football-turf|football-half-a|football-half-b|pickleball-court-1" (optional),
--    "start":"2026-12-25T18:00:00+05:30","end":"2026-12-25T19:00:00+05:30","note":"..."}
create or replace function public.channel_ingest(p_secret text, p_event jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare sec text := public._ch_secret(); act text := lower(coalesce(p_event->>'action', '')); src text := lower(coalesce(nullif(trim(p_event->>'source'), ''), 'other'));
        xr text := left(trim(coalesce(p_event->>'external_ref', '')), 60); sp text := lower(coalesce(p_event->>'sport', '')); cid uuid; cslug text := nullif(trim(p_event->>'court'), '');
        s timestamp; e timestamp; refs text; bid uuid;
begin
  if not public.check_rate_limit('channel_in', 600, 60) then raise exception 'TOO_MANY_REQUESTS'; end if;
  if sec is null or p_secret is null or p_secret <> sec or not coalesce((select enabled from public.channel_config where id = 1), false) then
    if not public.check_rate_limit('channel_bad', 10, 60) then raise exception 'TOO_MANY_REQUESTS'; end if;
    raise exception 'CHANNEL_DENIED';
  end if;
  if act not in ('taken', 'released') or src !~ '^[a-z0-9_-]{2,20}$' or xr = '' then raise exception 'INVALID_INPUT: action, source and external_ref are needed'; end if;
  if src in ('website', 'walk-in', 'admin-block') then raise exception 'INVALID_INPUT: source'; end if;
  if act = 'released' then
    delete from public.blocked_slots where source = src and external_ref = xr;
    return jsonb_build_object('ok', true, 'action', 'released', 'removed', found);
  end if;
  if sp not in ('football', 'pickleball') then raise exception 'INVALID_INPUT: sport'; end if;
  if cslug is not null then
    select id into cid from public.courts where slug = cslug and sport = sp and is_active;
    if cid is null then raise exception 'INVALID_INPUT: unknown court'; end if;
  end if;
  begin
    s := (p_event->>'start')::timestamptz at time zone 'Asia/Kolkata'; e := (p_event->>'end')::timestamptz at time zone 'Asia/Kolkata';
  exception when others then raise exception 'INVALID_INPUT: start and end must be date-times';
  end;
  if e <= s or e - s > interval '24 hours' or s < public.ist_now() - interval '1 day' or s > public.ist_now() + interval '400 days' then raise exception 'INVALID_INPUT: time range'; end if;
  begin
    insert into public.blocked_slots (sport, court_id, start_ts, end_ts, kind, reason, source, external_ref)
    values (sp, cid, s, e, 'other', left(initcap(src) || ' booking ' || xr || coalesce(' - ' || nullif(left(trim(p_event->>'note'), 120), ''), ''), 200), src, xr)
    on conflict (source, external_ref) where external_ref is not null do update set sport = excluded.sport, court_id = excluded.court_id, start_ts = excluded.start_ts, end_ts = excluded.end_ts, reason = excluded.reason
    returning id into bid;
  exception when others then
    if sqlerrm like 'BLOCK_CONFLICT%' then
      refs := substring(sqlerrm from 'bookings (.*)$');
      insert into public.channel_events (event, origin, ref, payload, status, last_error)
      values ('slot.conflict', src, xr, public._ch_payload('slot.conflict', src, xr, sp, cid, s, e, 'DOUBLE BOOKING with ' || coalesce(refs, '?')), 'failed', 'Double booking: ' || src || ' ' || xr || ' clashes with ' || coalesce(refs, 'a booking') || '. Sort it out by phone.');
      return jsonb_build_object('ok', false, 'conflict', true, 'bookings', refs);
    end if;
    raise;
  end;
  return jsonb_build_object('ok', true, 'action', 'taken', 'id', bid);
end $$;
revoke all on function public.channel_ingest(text, jsonb) from public;
grant execute on function public.channel_ingest(text, jsonb) to anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mfc-channel-sync';
    perform cron.schedule('mfc-channel-sync', '* * * * *', 'select public.channel_flush(50);');
  end if;
exception when others then raise notice 'pg_cron schedule skipped: %', sqlerrm;
end $$;


-- ================= 027_kredam_manual_mode.sql =================
-- 027: Kredam MANUAL mode for slot sync. Kredam publishes no API / webhook (checked 23 Dec 2026): it links Playo, Hudle,
--   District, KheloMore and TurfTown through venue logins and its own dashboard, where "blocking a slot closes it
--   everywhere at once". So the site lists what staff must block / free in Kredam, and staff tick each item off.
--   Manual mode = sync switched on with NO webhook address. Webhook mode (026) still works if Kredam adds one later.
-- Run after 026. Safe to run again.

-- owner: switch the to-do list on or off (does not touch a saved webhook address unless turning it on)
create or replace function public.channel_set_manual(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  update public.channel_config set enabled = p_enabled, webhook_url = case when p_enabled then null else webhook_url end where id = 1;
  perform public._audit('channel.manual', 'channel_config', '1', jsonb_build_object('enabled', p_enabled));
  return public.channel_status();
end $$;
revoke all on function public.channel_set_manual(boolean) from public, anon;
grant execute on function public.channel_set_manual(boolean) to authenticated;

-- what staff still have to do in Kredam: pending events that started on THIS site or at the counter.
-- Events that came FROM a marketplace are skipped (Kredam already syncs those). A "taken" and a "released" for the same
-- booking and time cancel each other out, so a hold that expired never shows up.
create or replace function public.channel_todo() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', e.id, 'created_at', e.created_at, 'action', case when e.event = 'slot.taken' then 'block' else 'free' end,
      'origin', e.origin, 'ref', e.ref, 'sport', e.payload->>'sport', 'court', e.payload->>'court_name', 'size', e.payload->>'size',
      'start', e.payload->>'start', 'end', e.payload->>'end', 'note', e.payload->>'note') order by e.payload->>'start', e.id)
    from public.channel_events e
   where e.status in ('pending', 'failed') and e.event in ('slot.taken', 'slot.released')
     and e.origin in ('website', 'walk-in', 'admin-block')
     and not exists (select 1 from public.channel_events o
                      where o.status in ('pending', 'failed') and o.id <> e.id and o.ref is not distinct from e.ref
                        and o.event <> e.event and o.payload->>'start' = e.payload->>'start' and o.payload->>'court' is not distinct from e.payload->>'court')), '[]'::jsonb);
end $$;
revoke all on function public.channel_todo() from public, anon;
grant execute on function public.channel_todo() to authenticated;

-- staff: "done in Kredam" (also clears the cancelled-out pairs and marketplace-origin events that never needed action)
create or replace function public.channel_mark_done(p_ids bigint[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.channel_events set status = 'sent', sent_at = now(), last_error = null
   where id = any (coalesce(p_ids, '{}')) and status in ('pending', 'failed');
  get diagnostics n = row_count;
  perform public._audit('channel.done', 'channel_events', n::text, jsonb_build_object('ids', p_ids));
  return public.channel_status();
end $$;
revoke all on function public.channel_mark_done(bigint[]) from public, anon;
grant execute on function public.channel_mark_done(bigint[]) to authenticated;


-- ================= 028_extend_inaugural_offer.sql =================
-- Extend the Inaugural offer (20% off) until 30 January 2027. It only ever moves the end date later.
-- It can also be changed any time from Admin > Pricing > Offers.
update public.offers set ends_on = date '2027-01-30'
 where label = 'Inaugural offer' and ends_on < date '2027-01-30';


-- ================= 029_pay_balance_online.sql =================
-- =====================================================================================
-- 029: pay the BALANCE online (the rest of the booking after the advance), with the same
--      online service charge (Admin > Settings > Online service charge %) added on top.
--   * payment_transactions.purpose: 'advance' (default, everything so far) or 'balance'
--   * bookings.balance_service_charge: the charge paid on the balance (service_charge stays the advance charge)
--   * pay_start('balance', booking) creates the Razorpay order for (amount - amount_paid) + charge
--   * _pay_apply marks the booking paid; the admin "Collect balance" button then no longer applies
--   * the refund quote counts the balance service charge as returnable too (never part of the suggestion)
-- Safe to run again.
-- =====================================================================================
alter table public.payment_transactions add column if not exists purpose text not null default 'advance';
alter table public.payment_transactions drop constraint if exists payment_transactions_purpose_check;
alter table public.payment_transactions add constraint payment_transactions_purpose_check check (purpose in ('advance', 'balance'));
alter table public.bookings add column if not exists balance_service_charge numeric(10,2) not null default 0;

create or replace function public._booking_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public._booking_json_core(p_id) || jsonb_build_object(
    'service_charge', coalesce((select service_charge from public.bookings where id = p_id), 0),
    'balance_service_charge', coalesce((select balance_service_charge from public.bookings where id = p_id), 0))
$$;
revoke all on function public._booking_json(uuid) from public, anon, authenticated;

create or replace function public._pay_apply(p_tx uuid, p_payment_id text, p_method text, p_signature text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.payment_transactions; b public.bookings; f public.fee_invoices; amt numeric; chg numeric;
begin
  select * into t from public.payment_transactions where id = p_tx for update;
  if t.status = 'paid' then return; end if;
  update public.payment_transactions set status = 'paid', provider_payment_id = p_payment_id, signature = coalesce(p_signature, signature),
         method = coalesce(p_method, method), updated_at = now() where id = p_tx;
  amt := t.amount_paise / 100.0; chg := coalesce(t.service_charge, 0);
  if t.booking_id is not null then
    select * into b from public.bookings where id = t.booking_id for update;
    if t.purpose = 'balance' then
      -- the rest of the booking paid online (venue balance + the online service charge on it)
      if b.status = 'confirmed' and b.payment_status = 'advance_paid' then
        update public.bookings set amount_paid = amount_paid + (amt - chg), balance_service_charge = chg, balance_paid_at = now(),
               payment_status = case when amount_paid + (amt - chg) >= amount then 'paid' else payment_status end where id = b.id;
        perform public._audit('booking.balance_paid_online', 'booking', b.ref, jsonb_build_object('amount', amt, 'service_charge', chg, 'payment', p_payment_id, 'method', p_method));
      elsif b.status in ('cancelled', 'expired') then
        update public.bookings set payment_status = 'refund_due', amount_paid = amount_paid + amt where id = b.id;
        perform public._audit('booking.balance_paid_after_cancel', 'booking', b.ref, jsonb_build_object('amount', amt, 'payment', p_payment_id));
      else
        perform public._audit('booking.balance_paid_twice', 'booking', b.ref, jsonb_build_object('amount', amt, 'payment', p_payment_id));
      end if;
    elsif b.status = 'pending' or (b.status = 'confirmed' and b.amount_paid = 0) then
      update public.bookings set status = 'confirmed', hold_expires_at = null, paid_at = now(), amount_paid = amount_paid + (amt - chg), service_charge = chg,
             payment_status = case when amount_paid + (amt - chg) >= amount then 'paid' else 'advance_paid' end where id = b.id;
      perform public._audit('booking.advance_paid', 'booking', b.ref, jsonb_build_object('amount', amt, 'service_charge', chg, 'payment', p_payment_id, 'method', p_method));
    else
      -- the hold ran out (or it was cancelled) before the money arrived: keep the money on record for a refund
      update public.bookings set payment_status = 'refund_due', amount_paid = amount_paid + amt where id = b.id;
      perform public._audit('booking.paid_after_expiry', 'booking', b.ref, jsonb_build_object('amount', amt, 'payment', p_payment_id));
    end if;
  else
    select * into f from public.fee_invoices where id = t.invoice_id for update;
    if f.status = 'unpaid' then
      update public.fee_invoices set status = 'paid', paid_at = now(), paid_via = 'online', payment_ref = p_payment_id, online_fee = greatest(amt - f.total, 0) where id = f.id;
      perform public._audit('fees.paid_online', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'payment', p_payment_id, 'method', p_method));
    else
      perform public._audit('fees.paid_twice', 'fee_invoices', f.number, jsonb_build_object('amount', amt, 'payment', p_payment_id));
    end if;
  end if;
end $$;
revoke all on function public._pay_apply(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.pay_start(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); b public.bookings; cu public.customers; f public.fee_invoices; g public.student_guardians;
        amt numeric; chg numeric := 0; rcpt text; descr text; nm text; em text; ph text; o jsonb; hold int;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if public.payment_mode() <> 'razorpay' then raise exception 'PAYMENT_MODE'; end if;
  if not public.check_rate_limit('pay:' || uid::text, 20, 3600) then raise exception 'TOO_MANY_REQUESTS'; end if;
  if p_kind = 'booking' then
    perform public.release_expired_holds();
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.status = 'confirmed' and b.amount_paid > 0 then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
    select * into cu from public.customers where id = b.customer_id;
    chg := public.online_fee_for(b.advance_amount); amt := b.advance_amount + chg; rcpt := b.ref; descr := 'Advance for booking ' || b.ref; nm := cu.name; em := cu.email; ph := cu.phone;
    -- keep the slot while the customer is in Razorpay (max 15 minutes past the normal hold)
    select hold_minutes into hold from public.court_settings where sport = b.sport;
    update public.bookings set hold_expires_at = least(greatest(hold_expires_at, now() + interval '8 minutes'), b.created_at + make_interval(mins => coalesce(hold, 10) + 15))
     where id = b.id;
  elsif p_kind = 'balance' then
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.payment_status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'confirmed' or b.payment_status <> 'advance_paid' or coalesce(b.no_show, false) or b.end_ts <= now() then raise exception 'INVALID_STATE'; end if;
    if b.amount - b.amount_paid <= 0 then raise exception 'ALREADY_PAID'; end if;
    select * into cu from public.customers where id = b.customer_id;
    chg := public.online_fee_for(b.amount - b.amount_paid); amt := (b.amount - b.amount_paid) + chg; rcpt := b.ref; descr := 'Balance for booking ' || b.ref;
    nm := cu.name; em := cu.email; ph := cu.phone;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found or not public.is_guardian_of(f.student_id) then raise exception 'NOT_FOUND'; end if;
    if f.status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
    select sg.* into g from public.student_guardians sg where sg.student_id = f.student_id and sg.email = public._my_email() limit 1;
    chg := public.online_fee_for(f.total);
    amt := f.total + chg; rcpt := f.number; descr := 'Academy fee ' || f.number; nm := g.name; em := g.email; ph := g.phone;
  else
    raise exception 'INVALID_INPUT';
  end if;
  if amt is null or amt < 1 then raise exception 'INVALID_STATE'; end if;
  perform public._sync_pay_mode();                                  -- demo checkout switches off from here on

  o := public._rzp_call('POST', '/orders', jsonb_build_object('amount', round(amt * 100)::bigint, 'currency', 'INR', 'receipt', left(rcpt, 40),
         'notes', jsonb_build_object('kind', p_kind, 'ref', rcpt, 'online_charge', chg)));
  insert into public.payment_transactions (booking_id, invoice_id, user_id, provider, provider_order_id, amount_paise, service_charge, status, raw, purpose)
  values (case when p_kind in ('booking', 'balance') then p_id end, case when p_kind = 'invoice' then p_id end, uid, 'razorpay', o ->> 'id', round(amt * 100)::bigint, chg, 'created', o, case when p_kind = 'balance' then 'balance' else 'advance' end);
  return jsonb_build_object('key_id', (select razorpay_key_id from public.payment_config where id = 1), 'order_id', o ->> 'id',
    'amount', round(amt * 100)::bigint, 'online_charge', chg, 'currency', 'INR', 'description', descr,
    'prefill', jsonb_build_object('name', coalesce(nm, ''), 'email', coalesce(em, ''), 'contact', coalesce(ph, '')));
end $$;
revoke all on function public.pay_start(text, uuid) from public, anon;
grant execute on function public.pay_start(text, uuid) to authenticated;

create or replace function public.admin_refund_quote(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; f public.fee_invoices; cfg public.court_settings; paid numeric; sc numeric := 0; lft_adv numeric := 0; done numeric; lft numeric; sug numeric; rule text;
        t public.payment_transactions; at_ts timestamp; hrs numeric;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if p_kind = 'booking' then
    select * into b from public.bookings where id = p_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    paid := coalesce(b.amount_paid, 0);
    done := coalesce((select sum(amount) from public.refunds where booking_id = p_id and status = 'done'), 0);
    select * into t from public.payment_transactions where booking_id = p_id and status = 'paid' order by created_at desc limit 1;
    select * into cfg from public.court_settings where sport = b.sport;
    sc := coalesce(b.service_charge, 0) + coalesce(b.balance_service_charge, 0);                       -- the 2% online service charge can be given back too, but is never part of the suggestion
    lft_adv := greatest(paid - done, 0); paid := paid + sc; lft := greatest(paid - done, 0);
    at_ts := coalesce(b.cancelled_at at time zone 'Asia/Kolkata', public.ist_now());
    hrs := round(extract(epoch from (b.start_ts - at_ts)) / 3600.0, 1);
    if coalesce(b.source, 'website') <> 'website' then
      sug := 0; rule := 'Booked on another app: refund it in that app. Record it here only if you paid it back yourself.';
    elsif b.status = 'expired' or (b.payment_status = 'refund_due' and b.cancelled_at is null) then
      sug := lft; rule := 'The payment arrived after the slot hold ran out, so everything goes back.';
    elsif coalesce(b.no_show, false) then
      sug := 0; rule := 'Marked as no-show: the advance is not refunded.';
    elsif b.sport = 'pickleball' then
      sug := 0; rule := 'Pickleball advance is not refunded (customers can reschedule instead).';
    elsif hrs >= cfg.cancel_cutoff_hours then
      sug := round(lft_adv * cfg.refund_percent / 100.0, 2);
      rule := format('%s %s hours before the start (%s or more): %s%% back.', case when b.cancelled_at is null then 'Cancelling now,' else 'Cancelled' end,
                     floor(hrs), cfg.cancel_cutoff_hours, cfg.refund_percent);
    else
      sug := 0; rule := format('%s %s hours before the start (less than %s): no refund.', case when b.cancelled_at is null then 'Cancelling now, only' else 'Cancelled only' end,
                     greatest(floor(hrs), 0), cfg.cancel_cutoff_hours);
    end if;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    select * into t from public.payment_transactions where invoice_id = p_id and status = 'paid' order by created_at desc limit 1;
    paid := case when f.status <> 'paid' then 0 when t.id is not null then t.amount_paise / 100.0 else f.total + coalesce(f.online_fee, 0) end;
    done := coalesce((select sum(amount) from public.refunds where invoice_id = p_id and status = 'done'), 0);
    lft := greatest(paid - done, 0);
    if (public.ist_now())::date < f.period_month then
      sug := lft; rule := 'The month has not started yet, so the full fee goes back.';
    else
      sug := 0; rule := 'Academy fees are not refunded once the month has started.';
    end if;
  else
    raise exception 'INVALID_INPUT';
  end if;
  return jsonb_build_object('paid', paid, 'refunded', done, 'left', lft, 'suggested', least(sug, lft), 'rule', rule,
    'online', (t.id is not null and t.provider = 'razorpay' and coalesce(t.provider_payment_id, '') like 'pay\_%'),
    'gateway', public.payment_mode() = 'razorpay',
    'method', t.method, 'owner', public.is_owner());
end $$;
revoke all on function public.admin_refund_quote(text, uuid) from public, anon;
grant execute on function public.admin_refund_quote(text, uuid) to authenticated;


-- 030: slot hold at "details" step (like cinema seat locking).
-- The customer's slot is now HELD (status 'pending', hold_minutes) as soon as they reach the details step;
-- players / notes are filled in afterwards with this function. The hold itself is unchanged.
create or replace function public.customer_update_hold(p_id uuid, p_players int, p_requests text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_players is null or p_players < 1 or p_players > 60 then raise exception 'INVALID_PLAYERS'; end if;
  if p_requests is not null and length(p_requests) > 500 then raise exception 'INVALID_INPUT'; end if;
  perform public.release_expired_holds();
  select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id
   where bk.id = p_id and c.user_id = auth.uid() for update of bk;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
  update public.bookings set players = p_players, special_requests = nullif(trim(coalesce(p_requests, '')), '') where id = p_id;
  return public._booking_json(p_id);
end $$;
revoke all on function public.customer_update_hold(uuid, int, text) from public, anon;
grant execute on function public.customer_update_hold(uuid, int, text) to authenticated;

-- ================= 030_stack_offers.sql =================
-- 030: every running offer applies, not just the biggest. Offers on the same play date and sport ADD UP
--   (Inaugural 20% + Christmas 10% = 30% off the price, capped at 100%). A promo code still competes with the
--   combined offer discount: the bigger of the two wins (they are not stacked).
-- Run after 029. Safe to run again.

create or replace function public._offers_for(p_sport text, p_date date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', o.label, 'percent_off', o.percent_off) order by o.percent_off desc, o.label), '[]'::jsonb)
    from public.offers o
   where o.is_active and (o.sport is null or o.sport = p_sport) and p_date between o.starts_on and o.ends_on
$$;
revoke all on function public._offers_for(text, date) from public, anon, authenticated;

create or replace function public.get_quote2(p_sport text, p_size text, p_date date, p_start time, p_slots int, p_promo text default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cfg public.court_settings; mins int; sub numeric; offs jsonb; o_pct numeric := 0; o_label text; o_disc numeric := 0;
        ppct int; plabel text; p_disc numeric := 0; promo_ok boolean := false; disc numeric; use_promo boolean;
begin
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then raise exception 'INVALID_SPORT'; end if;
  mins := greatest(coalesce(p_slots, 1), 1) * cfg.slot_minutes;
  sub := public._price(p_sport, p_size, p_date + coalesce(p_start, time '00:00'), mins);
  offs := public._offers_for(p_sport, p_date);
  if jsonb_array_length(offs) > 0 then
    select least(100, sum((x->>'percent_off')::numeric)), string_agg(x->>'label', ' + ' order by (x->>'percent_off')::numeric desc, x->>'label')
      into o_pct, o_label from jsonb_array_elements(offs) x;
    o_disc := round(sub * o_pct / 100.0, 2);
  end if;
  if p_promo is not null and length(trim(p_promo)) > 0 then
    select percent_off, label into ppct, plabel from public.pricing_settings
     where sport = p_sport and kind = 'promo' and is_active and upper(promo_code) = upper(trim(p_promo))
       and (valid_from is null or p_date >= valid_from) and (valid_to is null or p_date <= valid_to);
    if found then promo_ok := true; p_disc := round(sub * ppct / 100.0, 2); end if;
  end if;
  use_promo := promo_ok and p_disc > o_disc;
  disc := greatest(o_disc, p_disc);
  return jsonb_build_object('rate_per_hour', round(sub * 60.0 / mins, 2), 'minutes', mins, 'subtotal', sub, 'discount', disc, 'total', sub - disc,
    'requires_payment', (sub - disc) > 0,
    'offer_label', case when o_label is not null and not use_promo then o_label end,
    'offer_percent', case when o_label is not null and not use_promo then o_pct end,
    'offers', case when o_label is not null and not use_promo then offs else '[]'::jsonb end,
    'promo_applied', use_promo, 'promo_label', case when use_promo then plabel end,
    'promo_error', case when p_promo is not null and length(trim(p_promo)) > 0 and not promo_ok then 'INVALID_PROMO' end);
end $$;

create or replace function public.get_public_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(cs.sport, jsonb_build_object(
    'open_time', to_char(cs.open_time, 'HH24:MI'), 'close_time', to_char(cs.close_time, 'HH24:MI'),
    'slot_minutes', cs.slot_minutes, 'min_slots', cs.min_slots, 'max_slots', cs.max_slots,
    'advance_days', cs.advance_days, 'hold_minutes', cs.hold_minutes,
    'cancel_cutoff_hours', cs.cancel_cutoff_hours, 'refund_percent', cs.refund_percent,
    'coaching', case when cs.coaching_enabled then jsonb_build_object('start', to_char(cs.coaching_start, 'HH24:MI'), 'end', to_char(cs.coaching_end, 'HH24:MI')) end,
    'coaching_windows', coalesce((select jsonb_agg(jsonb_build_object('weekday', w.weekday, 'start', to_char(w.start_time, 'HH24:MI'), 'end', to_char(w.end_time, 'HH24:MI'), 'label', w.label) order by w.weekday, w.start_time)
                                    from public.coaching_windows w where w.sport = cs.sport), '[]'::jsonb),
    'terms', cs.terms,
    'court_name', (select c.name from public.courts c where c.sport = cs.sport and c.is_active order by c.sort_order limit 1),
    'courts', (select count(*) from public.courts c where c.sport = cs.sport and c.is_active),
    'sizes', (select jsonb_agg(jsonb_build_object('size', z.size, 'courts', z.n) order by z.size desc)
                from (select c.size, count(*) as n from public.courts c where c.sport = cs.sport and c.is_active and c.size is not null group by c.size) z),
    'prices', coalesce((select jsonb_agg(jsonb_build_object('size', r.size, 'day_type', r.day_type, 'from', to_char(r.from_time, 'HH24:MI'),
                         'to', to_char(r.to_time, 'HH24:MI'), 'price_60', r.price_60, 'price_30', r.price_30) order by r.sort_order, r.created_at)
                         from public.price_rules r where r.sport = cs.sport), '[]'::jsonb),
    'offer', (select jsonb_build_object('label', o.label, 'percent_off', o.percent_off, 'starts_on', o.starts_on, 'ends_on', o.ends_on)
                from public.offers o where o.is_active and (o.sport is null or o.sport = cs.sport) and o.ends_on >= public.ist_now()::date
               order by o.starts_on, o.percent_off desc limit 1),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('label', o.label, 'percent_off', o.percent_off, 'starts_on', o.starts_on, 'ends_on', o.ends_on) order by o.starts_on, o.percent_off desc)
                from public.offers o where o.is_active and (o.sport is null or o.sport = cs.sport) and o.ends_on >= public.ist_now()::date), '[]'::jsonb),
    'base_rate', coalesce((select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'base' and p.is_active), 0),
    'weekend_rate', (select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'weekend' and p.is_active),
    'advance_percent', cs.advance_percent,
    'payment_mode', public.payment_mode()
  )), '{}'::jsonb) from public.court_settings cs
$$;

-- ================= 031_email_notifications.sql =================
-- 031: branded HTML emails sent by the site (Resend) when an enquiry, academy registration or coach application comes in.
--   * the club gets the details (Reply-To = the person, so "Reply" goes to them), the person gets a thank-you with their reference
--   * emails are queued in email_outbox and sent once a minute by pg_cron (email_flush), like the slot sync in 026
--   * the Resend API key is kept only in Supabase Vault (name: resend_api_key). Sending stays OFF until the owner saves a sender
--     address and a key in Admin > Settings > Emails and turns it on.
-- Run after 030. Safe to run again.

create table if not exists public.email_config (
  id            int primary key default 1 check (id = 1),
  enabled       boolean not null default false,
  from_address  text,
  notify_to     text not null default 'support@marinafootballclub.com',
  logo_url      text not null default 'https://antokings.github.io/MarinaFC/icons/icon-192.png',
  whatsapp_url  text not null default 'https://wa.me/919176127400',
  club_phone    text not null default '+91 91761 27400',
  club_address  text not null default 'Azhwancherry, Mugalivakkam, Chennai, Tamil Nadu',
  last_error    text,
  last_sent_at  timestamptz
);
insert into public.email_config (id) values (1) on conflict do nothing;
alter table public.email_config enable row level security;
revoke all on public.email_config from anon, authenticated;
grant all on public.email_config to service_role;

create table if not exists public.email_outbox (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  to_address text not null,
  reply_to   text,
  subject    text not null,
  html       text not null,
  text_body  text not null,
  ref        text,
  status     text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts   int not null default 0,
  last_error text,
  sent_at    timestamptz
);
create index if not exists email_outbox_todo_idx on public.email_outbox (status, id);
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;
grant all on public.email_outbox to service_role;

create or replace function public._email_key() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare s text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into s using 'resend_api_key';
  return s;
end $$;
revoke all on function public._email_key() from public, anon, authenticated;

create or replace function public._email_esc(t text) returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- ["Label", "value", ...] -> [["Label","value"], ...] without the empty values
create or replace function public._email_rows(v text[]) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_array(v[i], v[i + 1]) order by i), '[]'::jsonb)
    from generate_series(1, coalesce(array_length(v, 1), 0), 2) i
   where nullif(trim(coalesce(v[i + 1], '')), '') is not null
$$;

create or replace function public._email_wa(p_phone text) returns text language sql immutable as $$
  select 'https://wa.me/' || case when length(d) = 10 then '91' || d when length(d) = 11 and left(d, 1) = '0' then '91' || right(d, 10) else d end
    from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) x
$$;

-- the one email layout: dark header with the logo, lime rule, sections of "label: value" rows, optional button, footer
-- p_sections: [{"title": "...", "rows": [["k","v"], ...]}  or  {"title": "...", "text": "..."}]
create or replace function public._email_build(p_heading text, p_intro text, p_sections jsonb, p_cta_label text, p_cta_url text, p_footer text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $f$
declare c public.email_config; h text; t text; sec jsonb; r jsonb;
begin
  select * into c from public.email_config where id = 1;
  t := p_heading || E'\n\n' || coalesce(p_intro, '') || E'\n';
  h := '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
    || '<body style="margin:0;padding:0;background:#e9f0ee"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9f0ee"><tr><td align="center" style="padding:24px 12px">'
    || '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif">'
    || '<tr><td style="background:#0c1210;padding:20px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>'
    || '<td><img src="' || public._email_esc(c.logo_url) || '" width="52" height="52" alt="Marina FC" style="display:block;border-radius:8px"></td>'
    || '<td style="padding-left:14px"><div style="color:#ffffff;font-size:22px;font-weight:800;letter-spacing:1px">MARINA <span style="color:#b6f23a">FC</span></div>'
    || '<div style="color:#9fb0a8;font-size:11px;letter-spacing:3px">PLAY. TRAIN. COMPETE.</div></td></tr></table></td></tr>'
    || '<tr><td style="height:4px;background:#b6f23a;font-size:0;line-height:0">&nbsp;</td></tr>'
    || '<tr><td style="padding:28px 28px 8px;color:#14201c">'
    || '<div style="font-size:21px;font-weight:700">' || public._email_esc(p_heading) || '</div>'
    || '<div style="margin-top:8px;color:#4a5a54;font-size:14px;line-height:1.55">' || public._email_esc(p_intro) || '</div>';
  for sec in select value from jsonb_array_elements(coalesce(p_sections, '[]'::jsonb)) loop
    if sec ? 'text' and nullif(trim(coalesce(sec->>'text', '')), '') is null then continue; end if;
    if sec ? 'rows' and jsonb_array_length(sec->'rows') = 0 then continue; end if;
    h := h || '<div style="margin-top:22px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#4d8a00;font-weight:700;border-bottom:2px solid #b6f23a;padding-bottom:6px">' || public._email_esc(sec->>'title') || '</div>';
    t := t || E'\n' || upper(sec->>'title') || E'\n';
    if sec ? 'text' then
      h := h || '<div style="padding-top:10px;color:#14201c;font-size:14px;line-height:1.6">' || replace(public._email_esc(sec->>'text'), E'\n', '<br>') || '</div>';
      t := t || (sec->>'text') || E'\n';
    else
      h := h || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px">';
      for r in select value from jsonb_array_elements(sec->'rows') loop
        h := h || '<tr><td valign="top" width="36%" style="padding:7px 8px 7px 0;color:#6b7a74;font-size:14px">' || public._email_esc(r->>0)
              || '</td><td style="padding:7px 0;color:#14201c;font-size:14px;font-weight:bold">' || public._email_esc(r->>1) || '</td></tr>';
        t := t || (r->>0) || ': ' || (r->>1) || E'\n';
      end loop;
      h := h || '</table>';
    end if;
  end loop;
  if p_cta_label is not null and p_cta_url is not null then
    h := h || '<div style="margin:26px 0 18px"><a href="' || public._email_esc(p_cta_url) || '" style="display:inline-block;background:#b6f23a;color:#0c1210;font-weight:bold;letter-spacing:1px;font-size:13px;text-decoration:none;padding:12px 22px;border-radius:4px">'
          || upper(public._email_esc(p_cta_label)) || '</a></div>';
    t := t || E'\n' || p_cta_label || ': ' || p_cta_url || E'\n';
  end if;
  h := h || '</td></tr><tr><td style="background:#f3f7f5;padding:16px 28px;color:#6b7a74;font-size:12px;line-height:1.6">'
    || public._email_esc(coalesce(p_footer, '')) || case when p_footer is not null then '<br>' else '' end
    || 'Marina FC &middot; ' || public._email_esc(c.club_address) || ' &middot; ' || public._email_esc(c.club_phone)
    || '</td></tr></table></td></tr></table></body></html>';
  t := t || E'\n' || coalesce(p_footer || E'\n', '') || 'Marina FC, ' || c.club_address || ', ' || c.club_phone;
  return jsonb_build_object('html', h, 'text', t);
end $f$;
revoke all on function public._email_build(text, text, jsonb, text, text, text) from public, anon, authenticated;

create or replace function public._email_enqueue(p_to text, p_subject text, p_mail jsonb, p_ref text, p_reply_to text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.email_outbox (to_address, reply_to, subject, html, text_body, ref)
  values (p_to, nullif(trim(coalesce(p_reply_to, '')), ''), left(p_subject, 200), p_mail->>'html', p_mail->>'text', p_ref);
end $$;
revoke all on function public._email_enqueue(text, text, jsonb, text, text) from public, anon, authenticated;

-- a new enquiry / registration / coach application -> an email to the club and a thank-you to the sender
create or replace function public._email_trg_lead() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.email_config; d jsonb := coalesce(new.details, '{}'); secs jsonb; subj text; head text; intro text; thing text; first text; mine jsonb;
begin
  begin
    select * into c from public.email_config where id = 1;
    if not coalesce(c.enabled, false) then return new; end if;
    first := coalesce(nullif(split_part(trim(coalesce(new.parent_name, new.name)), ' ', 1), ''), 'there');
    if new.kind = 'registration' then
      thing := case when new.wants_trial then 'free trial request' else 'academy registration' end;
      subj := initcap(thing) || ': ' || new.name || coalesce(' (' || new.program || ')', '');
      head := 'New ' || thing;
      intro := coalesce(new.parent_name, 'A parent') || ' would like to register ' || new.name || ' at the Marina FC academy' || case when new.wants_trial then ' and book a free trial session' else '' end || '.';
      secs := jsonb_build_array(
        jsonb_build_object('title', 'Player', 'rows', public._email_rows(array['Name', new.name, 'Date of birth', to_char(new.dob, 'FMDD FMMonth YYYY'), 'Gender', new.gender, 'Experience', d->>'experience'])),
        jsonb_build_object('title', 'Programme', 'rows', public._email_rows(array['Programme', new.program, 'Preferred batch', d->>'batch', 'Preferred slot', d->>'slot'])),
        jsonb_build_object('title', 'Parent / guardian', 'rows', public._email_rows(array['Name', new.parent_name, 'Phone', new.phone, 'WhatsApp', new.whatsapp, 'Email', new.email, 'Area', d->>'area'])),
        jsonb_build_object('title', 'Other information', 'rows', public._email_rows(array['Medical notes', d->>'medical', 'Heard about us', d->>'heard', 'Notes', new.message])));
      mine := jsonb_build_array(jsonb_build_object('title', 'What you sent', 'rows', public._email_rows(array['Player', new.name, 'Programme', new.program, 'Preferred batch', d->>'batch', 'Preferred slot', d->>'slot'])));
    elsif new.kind = 'enquiry' then
      thing := 'enquiry';
      subj := 'Enquiry: ' || coalesce(new.subject, 'General') || ' (' || new.name || ')';
      head := 'New enquiry';
      intro := new.name || ' sent an enquiry about ' || coalesce(new.subject, 'Marina FC') || '.';
      secs := jsonb_build_array(
        jsonb_build_object('title', 'Message', 'text', new.message),
        jsonb_build_object('title', 'Contact', 'rows', public._email_rows(array['Name', new.name, 'Phone', new.phone, 'Email', new.email, 'Topic', new.subject])));
      mine := jsonb_build_array(jsonb_build_object('title', 'Your message', 'text', new.message));
    else
      thing := 'coach application';
      subj := 'Coach application: ' || new.name || coalesce(' - ' || new.role, '');
      head := 'New coach application';
      intro := new.name || ' applied' || coalesce(' for ' || new.role, '') || '.';
      secs := jsonb_build_array(
        jsonb_build_object('title', 'Applicant', 'rows', public._email_rows(array['Name', new.name, 'Role', new.role, 'Licence', d->>'licence', 'Years of coaching', d->>'experience', 'Area', d->>'area', 'Phone', new.phone, 'Email', new.email])),
        jsonb_build_object('title', 'About', 'text', new.message),
        jsonb_build_object('title', 'CV', 'text', case when new.resume_path is not null then 'A CV was uploaded. Open it in Admin > Enquiries.' end));
      mine := jsonb_build_array(jsonb_build_object('title', 'What you sent', 'rows', public._email_rows(array['Role', new.role, 'Area', d->>'area'])));
    end if;
    perform public._email_enqueue(c.notify_to, subj, public._email_build(head, intro, secs, 'Reply on WhatsApp', public._email_wa(coalesce(new.whatsapp, new.phone)), 'Reference ' || new.ref), new.ref, new.email);
    if new.email is not null then
      perform public._email_enqueue(new.email, 'We received your ' || thing || ' - Marina FC',
        public._email_build('Thank you, ' || first, 'We have received your ' || thing || '. Our team will contact you soon to confirm the next steps.', mine, 'Chat on WhatsApp', c.whatsapp_url, 'Your reference is ' || new.ref), new.ref, c.notify_to);
    end if;
  exception when others then null;     -- an email problem must never stop an enquiry from being saved
  end;
  return new;
end $$;
drop trigger if exists trg_email_lead on public.leads;
create trigger trg_email_lead after insert on public.leads for each row execute function public._email_trg_lead();

-- send what is waiting through Resend
create or replace function public.email_flush(p_limit int default 20) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare cfg public.email_config; k text := public._email_key(); e record; r record; done int := 0; failed int := 0; body jsonb;
begin
  select * into cfg from public.email_config where id = 1;
  if not cfg.enabled then return jsonb_build_object('sent', 0, 'failed', 0); end if;
  if not pg_try_advisory_xact_lock(hashtext('mfc-email-flush')) then return jsonb_build_object('sent', 0, 'failed', 0, 'busy', true); end if;
  for e in select * from public.email_outbox where status = 'pending' or (status = 'failed' and attempts < 5) order by id limit greatest(1, least(p_limit, 50)) loop
    begin
      if k is null or cfg.from_address is null then raise exception 'EMAIL_NOT_SET: save the sender address and the Resend key'; end if;
      body := jsonb_build_object('from', cfg.from_address, 'to', jsonb_build_array(e.to_address), 'subject', e.subject, 'html', e.html, 'text', e.text_body)
              || case when e.reply_to is not null then jsonb_build_object('reply_to', e.reply_to) else '{}'::jsonb end;
      begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000'); exception when others then null; end;
      select * into r from extensions.http((
        'POST', 'https://api.resend.com/emails',
        array[extensions.http_header('Authorization', 'Bearer ' || k)],
        'application/json', body::text)::extensions.http_request);
      if r.status not between 200 and 299 then raise exception 'Resend answered %: %', r.status, left(coalesce(r.content, ''), 200); end if;
      update public.email_outbox set status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = null where id = e.id;
      done := done + 1;
    exception when others then
      update public.email_outbox set status = 'failed', attempts = attempts + 1, last_error = left(sqlerrm, 300) where id = e.id;
      update public.email_config set last_error = left(sqlerrm, 300) where id = 1;
      failed := failed + 1;
    end;
  end loop;
  update public.email_config set last_sent_at = case when done > 0 then now() else last_sent_at end, last_error = case when failed = 0 then null else last_error end where id = 1;
  return jsonb_build_object('sent', done, 'failed', failed);
end $$;
revoke all on function public.email_flush(int) from public, anon, authenticated;

create or replace function public.email_status() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.email_config;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into c from public.email_config where id = 1;
  return jsonb_build_object('enabled', c.enabled, 'from_address', c.from_address, 'notify_to', c.notify_to, 'key_set', public._email_key() is not null,
    'owner', public.is_owner(), 'last_sent_at', c.last_sent_at, 'last_error', c.last_error,
    'pending', (select count(*) from public.email_outbox where status = 'pending'),
    'failed', (select count(*) from public.email_outbox where status = 'failed'),
    'sent', (select count(*) from public.email_outbox where status = 'sent'),
    'recent', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
        select id, created_at, to_address, subject, status, attempts, last_error from public.email_outbox order by id desc limit 10) x), '[]'::jsonb));
end $$;
revoke all on function public.email_status() from public, anon;
grant execute on function public.email_status() to authenticated;

create or replace function public.email_save(p_enabled boolean, p_from text, p_notify_to text, p_key text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid; f text := nullif(trim(coalesce(p_from, '')), ''); n text := lower(trim(coalesce(p_notify_to, '')));
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  if f is not null and f !~ '^[^<>@\s][^<>@]*<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>$' and f !~ '^[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+$' then
    raise exception 'INVALID_INPUT: the sender must look like Marina FC <no-reply@yourdomain.com>';
  end if;
  if n !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_INPUT: enter the email address that should receive enquiries'; end if;
  if p_key is not null and length(trim(p_key)) > 0 then
    if length(trim(p_key)) < 16 then raise exception 'INVALID_INPUT: the Resend API key looks too short'; end if;
    execute 'select id from vault.secrets where name = $1 order by created_at desc limit 1' into sid using 'resend_api_key';
    if sid is null then perform vault.create_secret(trim(p_key), 'resend_api_key'); else perform vault.update_secret(sid, trim(p_key)); end if;
  end if;
  if p_enabled and (f is null or public._email_key() is null) then raise exception 'INVALID_INPUT: save the sender address and the Resend key before turning emails on'; end if;
  update public.email_config set enabled = p_enabled, from_address = f, notify_to = n where id = 1;
  perform public._audit('email.save', 'email_config', '1', jsonb_build_object('enabled', p_enabled));
  return public.email_status();
end $$;
revoke all on function public.email_save(boolean, text, text, text) from public, anon;
grant execute on function public.email_save(boolean, text, text, text) to authenticated;

-- owner: queue a sample email to the notification address and send it now
create or replace function public.email_send_test() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.email_config;
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  select * into c from public.email_config where id = 1;
  if not c.enabled then raise exception 'INVALID_INPUT: turn emails on first'; end if;
  perform public._email_enqueue(c.notify_to, 'Test email - Marina FC',
    public._email_build('Test email', 'If you can read this, the Marina FC website can send emails.',
      jsonb_build_array(jsonb_build_object('title', 'Sample', 'rows', public._email_rows(array['Sender', c.from_address, 'Sent to', c.notify_to]))),
      'Chat on WhatsApp', c.whatsapp_url, 'Test message'), 'TEST', null);
  perform public.email_flush(20);
  return public.email_status();
end $$;
revoke all on function public.email_send_test() from public, anon;
grant execute on function public.email_send_test() to authenticated;

create or replace function public.email_sync_now() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.email_outbox set attempts = 0 where status = 'failed';
  perform public.email_flush(50);
  return public.email_status();
end $$;
revoke all on function public.email_sync_now() from public, anon;
grant execute on function public.email_sync_now() to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mfc-email-flush';
    perform cron.schedule('mfc-email-flush', '* * * * *', 'select public.email_flush(20);');
  end if;
exception when others then raise notice 'pg_cron schedule skipped: %', sqlerrm;
end $$;

-- ================= 032_parent_child_link.sql =================
-- 032: parents link their own children from the portal (24 Dec 2026)
--   * a logged-in parent sends "my child is <name>, born <date>, the phone you have for me is <phone>"
--   * name + date of birth + a guardian phone already on that child's record all match -> linked at once
--   * anything else waits as a request for the office (Admin -> Students -> Link requests), who link it to the right child
--   * a linked parent can update their child's medical notes
-- Nobody can link themselves to a child by guessing: all three details must match a child already on record.
-- Run after 031. Safe to run again.

create table if not exists public.parent_link_requests (
  id          uuid primary key default gen_random_uuid(),
  ref         text not null unique default ('PL-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6))),
  email       text not null,                       -- the parent's login email (lower case)
  parent_name text,
  phone       text,                                -- 10 digits
  child_name  text not null check (length(trim(child_name)) between 2 and 80),
  child_dob   date,
  relation    text,
  note        text check (note is null or length(note) <= 500),
  status      text not null default 'pending' check (status in ('pending', 'linked', 'rejected')),
  auto_linked boolean not null default false,
  student_id  uuid references public.students (id) on delete set null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists parent_link_requests_email_idx on public.parent_link_requests (email);
alter table public.parent_link_requests enable row level security;
drop policy if exists plr_own   on public.parent_link_requests;
drop policy if exists plr_admin on public.parent_link_requests;
create policy plr_own   on public.parent_link_requests for select to authenticated using (email = public._my_email());
create policy plr_admin on public.parent_link_requests for select to authenticated using (public.is_admin());
revoke all on public.parent_link_requests from anon;
revoke insert, update, delete on public.parent_link_requests from authenticated;
grant select on public.parent_link_requests to authenticated;

create or replace function public._digits10(p text) returns text
language sql immutable as $$ select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10) $$;

-- the parent asks to be linked to a child
create or replace function public.parent_request_child_link(
  p_child_name text, p_dob date, p_phone text, p_relation text default null, p_parent_name text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare me text := public._my_email(); ph text := public._digits10(p_phone); cn text := trim(coalesce(p_child_name, ''));
        s public.students; n int; r public.parent_link_requests;
begin
  if me is null then raise exception 'NOT_LOGGED_IN'; end if;
  if length(cn) < 2 or length(cn) > 80 then raise exception 'INVALID_NAME'; end if;
  if p_dob is null or p_dob > current_date or p_dob < date '1990-01-01' then raise exception 'INVALID_DOB'; end if;
  if ph !~ '^[6-9][0-9]{9}$' then raise exception 'INVALID_PHONE'; end if;
  if not public.check_rate_limit('plink:' || me, 8, 3600) then raise exception 'RATE_LIMITED'; end if;

  -- a child that matches on all three details (name, date of birth, a guardian phone on record)
  select count(*) into n from public.students st
   where lower(trim(st.name)) = lower(cn) and st.dob = p_dob and st.status <> 'left'
     and exists (select 1 from public.student_guardians g where g.student_id = st.id and public._digits10(g.phone) = ph);
  if n = 1 then
    select st.* into s from public.students st
     where lower(trim(st.name)) = lower(cn) and st.dob = p_dob and st.status <> 'left'
       and exists (select 1 from public.student_guardians g where g.student_id = st.id and public._digits10(g.phone) = ph);
    insert into public.student_guardians (student_id, name, email, phone, relation)
    values (s.id, nullif(trim(p_parent_name), ''), me, ph, nullif(trim(p_relation), ''))
    on conflict (student_id, email) do nothing;
    insert into public.parent_link_requests (email, parent_name, phone, child_name, child_dob, relation, note, status, auto_linked, student_id, resolved_at)
    values (me, nullif(trim(p_parent_name), ''), ph, cn, p_dob, nullif(trim(p_relation), ''), nullif(trim(p_note), ''), 'linked', true, s.id, now()) returning * into r;
    perform public._audit('parent.linked', 'students', s.name, jsonb_build_object('email', me, 'auto', true));
    return jsonb_build_object('status', 'linked', 'student_id', s.id, 'child_name', s.name, 'ref', r.ref);
  end if;

  -- otherwise the office checks it (the same request is not queued twice)
  select * into r from public.parent_link_requests
   where email = me and status = 'pending' and lower(trim(child_name)) = lower(cn) and child_dob = p_dob limit 1;
  if not found then
    insert into public.parent_link_requests (email, parent_name, phone, child_name, child_dob, relation, note)
    values (me, nullif(trim(p_parent_name), ''), ph, cn, p_dob, nullif(trim(p_relation), ''), nullif(trim(p_note), '')) returning * into r;
  end if;
  return jsonb_build_object('status', 'pending', 'ref', r.ref);
end $$;
revoke all on function public.parent_request_child_link(text, date, text, text, text, text) from public, anon;
grant execute on function public.parent_request_child_link(text, date, text, text, text, text) to authenticated;

-- the office links a request to a child (or turns it down)
create or replace function public.admin_resolve_link_request(p_id uuid, p_student uuid default null, p_reject boolean default false)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.parent_link_requests; s public.students;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into r from public.parent_link_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'pending' then raise exception 'ALREADY_DONE'; end if;
  if p_reject then
    update public.parent_link_requests set status = 'rejected', resolved_at = now() where id = p_id;
    perform public._audit('parent.link_rejected', 'parent_link_requests', r.ref, '{}'::jsonb);
    return;
  end if;
  select * into s from public.students where id = p_student;
  if not found then raise exception 'CHOOSE_A_CHILD'; end if;
  insert into public.student_guardians (student_id, name, email, phone, relation)
  values (s.id, r.parent_name, r.email, r.phone, r.relation) on conflict (student_id, email) do nothing;
  update public.parent_link_requests set status = 'linked', student_id = s.id, resolved_at = now() where id = p_id;
  perform public._audit('parent.linked', 'students', s.name, jsonb_build_object('email', r.email, 'auto', false));
end $$;
revoke all on function public.admin_resolve_link_request(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_resolve_link_request(uuid, uuid, boolean) to authenticated;

-- a linked parent keeps the medical notes current
create or replace function public.parent_update_child_medical(p_student uuid, p_medical text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_guardian_of(p_student) then raise exception 'FORBIDDEN'; end if;
  if length(coalesce(p_medical, '')) > 500 then raise exception 'TOO_LONG'; end if;
  update public.students set medical = nullif(trim(p_medical), '') where id = p_student;
end $$;
revoke all on function public.parent_update_child_medical(uuid, text) from public, anon;
grant execute on function public.parent_update_child_medical(uuid, text) to authenticated;

-- ================= 033_name_capitals.sql =================
-- 033: names start with a capital letter (24 Dec 2026)
--   Students and their parents/guardians are saved as "Test Player", not "test player", so every list, invoice, report
--   and download shows them properly. Only a word typed entirely in lower case is changed ("McDonald" and "AIFF" stay).
--   Existing records are tidied once. Run after 032. Safe to run again.

create or replace function public._title_case(p text) returns text
language sql immutable as $$
  select nullif(string_agg(case when w = lower(w) then upper(left(w, 1)) || substr(w, 2) else w end, ' '), '')
    from regexp_split_to_table(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g'), ' ') as w
$$;

create or replace function public._name_capitals() returns trigger language plpgsql as $$
begin
  new.name := public._title_case(new.name);
  return new;
end $$;

drop trigger if exists trg_students_name_capitals on public.students;
create trigger trg_students_name_capitals before insert or update of name on public.students
  for each row execute function public._name_capitals();
drop trigger if exists trg_guardians_name_capitals on public.student_guardians;
create trigger trg_guardians_name_capitals before insert or update of name on public.student_guardians
  for each row execute function public._name_capitals();

-- tidy what is already saved (only rows that change are touched)
update public.students         set name = public._title_case(name) where name is distinct from public._title_case(name);
update public.student_guardians set name = public._title_case(name) where name is not null and name is distinct from public._title_case(name);

-- ================= 034_name_acronyms.sql =================
-- 034: abbreviations stay in capitals in names (CRM, AIFF, AFC, FC, MFC): "test crm" -> "Test CRM", not "Test Crm".
--   Replaces the helper from 033 and tidies names already saved. Run after 033. Safe to run again.

create or replace function public._title_case(p text) returns text
language sql immutable as $$
  select nullif(string_agg(
           case when lower(w) in ('crm', 'aiff', 'afc', 'fc', 'mfc') then upper(w)
                when w = lower(w) then upper(left(w, 1)) || substr(w, 2)
                else w end, ' '), '')
    from regexp_split_to_table(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g'), ' ') as w
$$;

update public.students          set name = public._title_case(name) where name is distinct from public._title_case(name);
update public.student_guardians set name = public._title_case(name) where name is not null and name is distinct from public._title_case(name);

-- ================= 035_test_payment_amount.sql =================
-- 035: test logins pay a flat ₹1 through Razorpay.
-- Real customers are never affected: only the emails listed in payment_config.test_amount_emails are charged ₹1
-- (turf advance, balance and academy fee), with no service charge. Empty the list to switch this off:
--   update payment_config set test_amount_emails = '{}' where id = 1;
alter table public.payment_config add column if not exists test_amount_emails text[] not null default '{}';
update public.payment_config set test_amount_emails = array['orbit@vinsinfo.com'] where id = 1 and test_amount_emails = '{}';

create or replace function public.pay_start(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); b public.bookings; cu public.customers; f public.fee_invoices; g public.student_guardians;
        amt numeric; chg numeric := 0; rcpt text; descr text; nm text; em text; ph text; o jsonb; hold int;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if public.payment_mode() <> 'razorpay' then raise exception 'PAYMENT_MODE'; end if;
  if not public.check_rate_limit('pay:' || uid::text, 20, 3600) then raise exception 'TOO_MANY_REQUESTS'; end if;
  if p_kind = 'booking' then
    perform public.release_expired_holds();
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.status = 'confirmed' and b.amount_paid > 0 then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
    select * into cu from public.customers where id = b.customer_id;
    chg := public.online_fee_for(b.advance_amount); amt := b.advance_amount + chg; rcpt := b.ref; descr := 'Advance for booking ' || b.ref; nm := cu.name; em := cu.email; ph := cu.phone;
    -- keep the slot while the customer is in Razorpay (max 15 minutes past the normal hold)
    select hold_minutes into hold from public.court_settings where sport = b.sport;
    update public.bookings set hold_expires_at = least(greatest(hold_expires_at, now() + interval '8 minutes'), b.created_at + make_interval(mins => coalesce(hold, 10) + 15))
     where id = b.id;
  elsif p_kind = 'balance' then
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.payment_status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'confirmed' or b.payment_status <> 'advance_paid' or coalesce(b.no_show, false) or b.end_ts <= now() then raise exception 'INVALID_STATE'; end if;
    if b.amount - b.amount_paid <= 0 then raise exception 'ALREADY_PAID'; end if;
    select * into cu from public.customers where id = b.customer_id;
    chg := public.online_fee_for(b.amount - b.amount_paid); amt := (b.amount - b.amount_paid) + chg; rcpt := b.ref; descr := 'Balance for booking ' || b.ref;
    nm := cu.name; em := cu.email; ph := cu.phone;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found or not public.is_guardian_of(f.student_id) then raise exception 'NOT_FOUND'; end if;
    if f.status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
    select sg.* into g from public.student_guardians sg where sg.student_id = f.student_id and sg.email = public._my_email() limit 1;
    chg := public.online_fee_for(f.total);
    amt := f.total + chg; rcpt := f.number; descr := 'Academy fee ' || f.number; nm := g.name; em := g.email; ph := g.phone;
  else
    raise exception 'INVALID_INPUT';
  end if;
  -- test logins (payment_config.test_amount_emails) are charged a flat ₹1 with no service charge, so the live checkout can be tried cheaply
  if lower(coalesce(public._my_email(), em, '')) = any (select lower(x) from unnest((select test_amount_emails from public.payment_config where id = 1)) x) then
    amt := 1; chg := 0;
  end if;
  if amt is null or amt < 1 then raise exception 'INVALID_STATE'; end if;
  perform public._sync_pay_mode();                                  -- demo checkout switches off from here on

  o := public._rzp_call('POST', '/orders', jsonb_build_object('amount', round(amt * 100)::bigint, 'currency', 'INR', 'receipt', left(rcpt, 40),
         'notes', jsonb_build_object('kind', p_kind, 'ref', rcpt, 'online_charge', chg)));
  insert into public.payment_transactions (booking_id, invoice_id, user_id, provider, provider_order_id, amount_paise, service_charge, status, raw, purpose)
  values (case when p_kind in ('booking', 'balance') then p_id end, case when p_kind = 'invoice' then p_id end, uid, 'razorpay', o ->> 'id', round(amt * 100)::bigint, chg, 'created', o, case when p_kind = 'balance' then 'balance' else 'advance' end);
  return jsonb_build_object('key_id', (select razorpay_key_id from public.payment_config where id = 1), 'order_id', o ->> 'id',
    'amount', round(amt * 100)::bigint, 'online_charge', chg, 'currency', 'INR', 'description', descr,
    'prefill', jsonb_build_object('name', coalesce(nm, ''), 'email', coalesce(em, ''), 'contact', coalesce(ph, '')));
end $$;
revoke all on function public.pay_start(text, uuid) from public, anon;
grant execute on function public.pay_start(text, uuid) to authenticated;

-- ================= 036_test_payment_amount_setting.sql =================
-- 036: the amount test logins pay is a setting (payment_config.test_amount, in rupees) instead of a fixed ₹1.
-- Change it any time:  update payment_config set test_amount = 50 where id = 1;   (Razorpay minimum is ₹1)
alter table public.payment_config add column if not exists test_amount numeric(10,2) not null default 1 check (test_amount >= 1);
update public.payment_config set test_amount = 50 where id = 1;

create or replace function public.pay_start(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); b public.bookings; cu public.customers; f public.fee_invoices; g public.student_guardians;
        amt numeric; chg numeric := 0; rcpt text; descr text; nm text; em text; ph text; o jsonb; hold int;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if public.payment_mode() <> 'razorpay' then raise exception 'PAYMENT_MODE'; end if;
  if not public.check_rate_limit('pay:' || uid::text, 20, 3600) then raise exception 'TOO_MANY_REQUESTS'; end if;
  if p_kind = 'booking' then
    perform public.release_expired_holds();
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.status = 'confirmed' and b.amount_paid > 0 then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
    select * into cu from public.customers where id = b.customer_id;
    chg := public.online_fee_for(b.advance_amount); amt := b.advance_amount + chg; rcpt := b.ref; descr := 'Advance for booking ' || b.ref; nm := cu.name; em := cu.email; ph := cu.phone;
    -- keep the slot while the customer is in Razorpay (max 15 minutes past the normal hold)
    select hold_minutes into hold from public.court_settings where sport = b.sport;
    update public.bookings set hold_expires_at = least(greatest(hold_expires_at, now() + interval '8 minutes'), b.created_at + make_interval(mins => coalesce(hold, 10) + 15))
     where id = b.id;
  elsif p_kind = 'balance' then
    select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id where bk.id = p_id and c.user_id = uid for update of bk;
    if not found then raise exception 'NOT_FOUND'; end if;
    if b.payment_status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if b.status <> 'confirmed' or b.payment_status <> 'advance_paid' or coalesce(b.no_show, false) or b.end_ts <= now() then raise exception 'INVALID_STATE'; end if;
    if b.amount - b.amount_paid <= 0 then raise exception 'ALREADY_PAID'; end if;
    select * into cu from public.customers where id = b.customer_id;
    chg := public.online_fee_for(b.amount - b.amount_paid); amt := (b.amount - b.amount_paid) + chg; rcpt := b.ref; descr := 'Balance for booking ' || b.ref;
    nm := cu.name; em := cu.email; ph := cu.phone;
  elsif p_kind = 'invoice' then
    select * into f from public.fee_invoices where id = p_id;
    if not found or not public.is_guardian_of(f.student_id) then raise exception 'NOT_FOUND'; end if;
    if f.status = 'paid' then raise exception 'ALREADY_PAID'; end if;
    if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
    select sg.* into g from public.student_guardians sg where sg.student_id = f.student_id and sg.email = public._my_email() limit 1;
    chg := public.online_fee_for(f.total);
    amt := f.total + chg; rcpt := f.number; descr := 'Academy fee ' || f.number; nm := g.name; em := g.email; ph := g.phone;
  else
    raise exception 'INVALID_INPUT';
  end if;
  -- test logins (payment_config.test_amount_emails) are charged payment_config.test_amount (₹) with no service charge, so the live checkout can be tried cheaply
  if lower(coalesce(public._my_email(), em, '')) = any (select lower(x) from unnest((select test_amount_emails from public.payment_config where id = 1)) x) then
    amt := coalesce((select test_amount from public.payment_config where id = 1), 1); chg := 0;
  end if;
  if amt is null or amt < 1 then raise exception 'INVALID_STATE'; end if;
  perform public._sync_pay_mode();                                  -- demo checkout switches off from here on

  o := public._rzp_call('POST', '/orders', jsonb_build_object('amount', round(amt * 100)::bigint, 'currency', 'INR', 'receipt', left(rcpt, 40),
         'notes', jsonb_build_object('kind', p_kind, 'ref', rcpt, 'online_charge', chg)));
  insert into public.payment_transactions (booking_id, invoice_id, user_id, provider, provider_order_id, amount_paise, service_charge, status, raw, purpose)
  values (case when p_kind in ('booking', 'balance') then p_id end, case when p_kind = 'invoice' then p_id end, uid, 'razorpay', o ->> 'id', round(amt * 100)::bigint, chg, 'created', o, case when p_kind = 'balance' then 'balance' else 'advance' end);
  return jsonb_build_object('key_id', (select razorpay_key_id from public.payment_config where id = 1), 'order_id', o ->> 'id',
    'amount', round(amt * 100)::bigint, 'online_charge', chg, 'currency', 'INR', 'description', descr,
    'prefill', jsonb_build_object('name', coalesce(nm, ''), 'email', coalesce(em, ''), 'contact', coalesce(ph, '')));
end $$;
revoke all on function public.pay_start(text, uuid) from public, anon;
grant execute on function public.pay_start(text, uuid) to authenticated;

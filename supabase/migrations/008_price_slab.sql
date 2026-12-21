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

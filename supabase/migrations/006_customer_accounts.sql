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

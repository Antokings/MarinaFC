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

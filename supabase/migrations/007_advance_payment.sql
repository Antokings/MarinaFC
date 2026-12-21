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

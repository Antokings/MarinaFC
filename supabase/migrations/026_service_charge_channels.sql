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

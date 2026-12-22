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

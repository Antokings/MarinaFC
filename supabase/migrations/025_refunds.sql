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

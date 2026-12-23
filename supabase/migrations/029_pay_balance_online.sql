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

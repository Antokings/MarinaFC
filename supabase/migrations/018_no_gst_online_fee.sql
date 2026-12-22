-- 018: NO GST on academy fees + online payment charge passed on to parents (user, 22 Dec 2026)
--   * Marina FC is not under GST: GST is switched off for fees (0%, no GSTIN on invoices).
--   * Paying a fee ONLINE adds Razorpay's transaction charge so the club receives the full fee.
--     Razorpay standard pricing: 2% + 18% GST on that 2% = 2.36% of what is charged. To receive ₹X in full the
--     parent pays X × 2.36 / 97.64 extra, rounded up to the rupee (₹3,500 → ₹85, ₹2,500 → ₹61).
--     The % is editable in Admin → Settings (0 = no charge). Cash / UPI paid at the office: no charge.
--   * Turf booking advances are unchanged (no extra charge).
-- Run after 017. Safe to run again.

update public.business_settings set gst_percent = 0, gstin = null where id = 1;
alter table public.business_settings add column if not exists online_fee_percent numeric(5,2) not null default 2.36
  check (online_fee_percent >= 0 and online_fee_percent < 10);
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

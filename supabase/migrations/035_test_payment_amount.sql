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

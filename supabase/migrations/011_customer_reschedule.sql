-- 011: customers reschedule their own paid bookings (user's rules, 22 Dec 2026)
--   * up to 30 minutes before the booking starts, into any free slot of the same length
--   * the new date can be at most 4 days after the ORIGINAL booking date
--   * 2 reschedules in total; the 2nd is the FINAL one and needs the customer's OK:
--     after a final reschedule, a no-show forfeits the 40% advance (no refund)
--   * price follows the new slot: more → the difference is added to the balance at the venue;
--     less → the balance at the venue goes down
-- Safe to run more than once.

alter table public.court_settings add column if not exists reschedule_cutoff_minutes int not null default 30;
alter table public.court_settings add column if not exists reschedule_window_days    int not null default 4;
alter table public.court_settings add column if not exists max_reschedules           int not null default 2;

alter table public.bookings add column if not exists reschedule_count   int not null default 0;
alter table public.bookings add column if not exists original_start_ts  timestamp;
alter table public.bookings add column if not exists advance_forfeit    boolean not null default false;
alter table public.bookings add column if not exists last_rescheduled_at timestamptz;

-- reschedule facts for one booking (used by the JSON below and by the function)
create or replace function public._reschedule_info(b public.bookings) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cfg public.court_settings; deadline timestamp; latest date; left_ int; can boolean; why text;
begin
  select * into cfg from public.court_settings where sport = b.sport;
  deadline := b.start_ts - cfg.reschedule_cutoff_minutes * interval '1 minute';
  latest   := coalesce(b.original_start_ts, b.start_ts)::date + cfg.reschedule_window_days;
  left_    := greatest(cfg.max_reschedules - b.reschedule_count, 0);
  why := case
    when b.status <> 'confirmed' then 'NOT_CONFIRMED'
    when b.amount > 0 and b.amount_paid <= 0 then 'NOT_PAID'
    when left_ = 0 then 'RESCHEDULE_LIMIT'
    when public.ist_now() > deadline then 'RESCHEDULE_TOO_LATE'
    when latest < public.ist_now()::date then 'RESCHEDULE_WINDOW_OVER'
  end;
  can := why is null;
  return jsonb_build_object('reschedules_used', b.reschedule_count, 'reschedules_left', left_,
    'can_reschedule', can, 'reschedule_block', why, 'next_is_final', can and left_ = 1,
    'reschedule_deadline', to_char(deadline, 'YYYY-MM-DD"T"HH24:MI'), 'reschedule_latest_date', latest,
    'original_date', coalesce(b.original_start_ts, b.start_ts)::date, 'advance_forfeit', b.advance_forfeit,
    'reschedule_cutoff_minutes', cfg.reschedule_cutoff_minutes, 'max_reschedules', cfg.max_reschedules);
end $$;
revoke all on function public._reschedule_info(public.bookings) from public, anon, authenticated;

-- booking JSON = the 008 shape + reschedule facts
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
    'cancelled_at', b.cancelled_at, 'cancel_reason', b.cancel_reason,
    'last_rescheduled_at', b.last_rescheduled_at) || public._reschedule_info(b)
  from public.bookings b join public.courts c on c.id = b.court_id join public.customers cu on cu.id = b.customer_id
  where b.id = p_id
$$;

-- what moving a booking would cost (price of the new slot vs. the current one)
create or replace function public.customer_reschedule_quote(p_id uuid, p_date date, p_start time) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare b public.bookings; cfg public.court_settings; q jsonb; newtotal numeric;
begin
  select bk.* into b from public.bookings bk join public.customers cu on cu.id = bk.customer_id
   where bk.id = p_id and auth.uid() is not null and cu.user_id = auth.uid();
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into cfg from public.court_settings where sport = b.sport;
  q := public.get_quote2(b.sport, b.size, p_date, p_start, (b.duration_minutes / cfg.slot_minutes)::int, b.promo_code);
  newtotal := (q->>'total')::numeric;
  return jsonb_build_object('old_amount', b.amount, 'new_amount', newtotal, 'difference', newtotal - b.amount,
    'amount_paid', b.amount_paid, 'new_balance_due', greatest(newtotal - b.amount_paid, 0),
    'offer_label', q->>'offer_label', 'offer_percent', q->>'offer_percent');
end $$;

create or replace function public.customer_reschedule_booking(p_id uuid, p_date date, p_start time, p_accept_final boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings; cfg public.court_settings; info jsonb; ns timestamp; ne timestamp; q jsonb; newtotal numeric;
        c record; placed boolean := false; last_err text := 'SLOT_TAKEN'; final_ boolean; old_start timestamp;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  perform public.release_expired_holds();
  select bk.* into b from public.bookings bk join public.customers cu on cu.id = bk.customer_id
   where bk.id = p_id and cu.user_id = auth.uid() for update of bk;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into cfg from public.court_settings where sport = b.sport;
  info := public._reschedule_info(b);
  if not (info->>'can_reschedule')::boolean then raise exception '%', info->>'reschedule_block'; end if;
  final_ := (info->>'next_is_final')::boolean;
  if final_ and not coalesce(p_accept_final, false) then raise exception 'FINAL_RESCHEDULE_CONFIRM'; end if;

  if p_date is null or p_start is null then raise exception 'INVALID_INPUT'; end if;
  if p_date > (info->>'reschedule_latest_date')::date then raise exception 'RESCHEDULE_OUT_OF_WINDOW'; end if;
  ns := p_date + p_start; ne := ns + (b.end_ts - b.start_ts);
  if ns = b.start_ts then raise exception 'RESCHEDULE_SAME_SLOT'; end if;
  if ns < public.ist_now() + cfg.reschedule_cutoff_minutes * interval '1 minute' then raise exception 'RESCHEDULE_TOO_SOON'; end if;

  q := public.get_quote2(b.sport, b.size, p_date, p_start, (b.duration_minutes / cfg.slot_minutes)::int, b.promo_code);
  newtotal := (q->>'total')::numeric;
  old_start := b.start_ts;

  -- same court first, then any other court of the same size (e.g. the other 5v5 half)
  for c in select id from public.courts where sport = b.sport and is_active and size is not distinct from b.size
            order by (id = b.court_id) desc, sort_order, created_at loop
    begin
      update public.bookings set
        court_id = c.id, start_ts = ns, end_ts = ne,
        original_start_ts = coalesce(original_start_ts, old_start),
        reschedule_count = reschedule_count + 1, last_rescheduled_at = now(),
        advance_forfeit = advance_forfeit or final_,
        rate_per_hour = (q->>'rate_per_hour')::numeric, discount_amount = (q->>'discount')::numeric,
        offer_label = case when q->>'offer_label' is not null then (q->>'offer_label') || ' ' || (q->>'offer_percent') || '%' end,
        amount = newtotal,
        payment_status = case when newtotal = 0 then payment_status
                              when amount_paid >= newtotal then 'paid'
                              when amount_paid > 0 then 'advance_paid' else payment_status end
      where id = p_id;
      placed := true; exit;
    exception
      when exclusion_violation then last_err := 'SLOT_TAKEN';
      when others then
        if sqlerrm like 'SLOT_BLOCKED%' or sqlerrm like 'COACHING%' or sqlerrm in ('PAST_SLOT', 'TOO_FAR_AHEAD', 'OUTSIDE_HOURS', 'COURT_UNAVAILABLE', 'TOURNAMENT_DAY', 'INVALID_RANGE')
        then last_err := sqlerrm; else raise; end if;
    end;
  end loop;
  if not placed then raise exception '%', last_err; end if;

  perform public._audit('booking.customer_reschedule', 'booking', b.ref,
    jsonb_build_object('from', old_start, 'to', ns, 'count', b.reschedule_count + 1, 'final', final_, 'old_amount', b.amount, 'new_amount', newtotal));
  return public._booking_json(p_id);
end $$;

revoke all on function public.customer_reschedule_quote(uuid, date, time) from public, anon;
revoke all on function public.customer_reschedule_booking(uuid, date, time, boolean) from public, anon;
grant execute on function public.customer_reschedule_quote(uuid, date, time) to authenticated;
grant execute on function public.customer_reschedule_booking(uuid, date, time, boolean) to authenticated;

-- booking terms mention the reschedule rules
update public.court_settings set terms = terms || E'\n• Reschedule: you can move a paid booking yourself from My bookings up to 30 minutes before it starts, to a free slot within 4 days of the original date. 2 reschedules allowed; the second is final. If you don''t come after a final reschedule, the 40% advance is not refunded. If the new slot costs more, the difference is paid at the venue; if it costs less, the venue balance goes down.'
 where terms not like '%Reschedule:%';

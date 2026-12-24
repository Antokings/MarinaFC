-- 030: every running offer applies, not just the biggest. Offers on the same play date and sport ADD UP
--   (Inaugural 20% + Christmas 10% = 30% off the price, capped at 100%). A promo code still competes with the
--   combined offer discount: the bigger of the two wins (they are not stacked).
-- Run after 029. Safe to run again.

create or replace function public._offers_for(p_sport text, p_date date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', o.label, 'percent_off', o.percent_off) order by o.percent_off desc, o.label), '[]'::jsonb)
    from public.offers o
   where o.is_active and (o.sport is null or o.sport = p_sport) and p_date between o.starts_on and o.ends_on
$$;
revoke all on function public._offers_for(text, date) from public, anon, authenticated;

create or replace function public.get_quote2(p_sport text, p_size text, p_date date, p_start time, p_slots int, p_promo text default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cfg public.court_settings; mins int; sub numeric; offs jsonb; o_pct numeric := 0; o_label text; o_disc numeric := 0;
        ppct int; plabel text; p_disc numeric := 0; promo_ok boolean := false; disc numeric; use_promo boolean;
begin
  select * into cfg from public.court_settings where sport = p_sport;
  if not found then raise exception 'INVALID_SPORT'; end if;
  mins := greatest(coalesce(p_slots, 1), 1) * cfg.slot_minutes;
  sub := public._price(p_sport, p_size, p_date + coalesce(p_start, time '00:00'), mins);
  offs := public._offers_for(p_sport, p_date);
  if jsonb_array_length(offs) > 0 then
    select least(100, sum((x->>'percent_off')::numeric)), string_agg(x->>'label', ' + ' order by (x->>'percent_off')::numeric desc, x->>'label')
      into o_pct, o_label from jsonb_array_elements(offs) x;
    o_disc := round(sub * o_pct / 100.0, 2);
  end if;
  if p_promo is not null and length(trim(p_promo)) > 0 then
    select percent_off, label into ppct, plabel from public.pricing_settings
     where sport = p_sport and kind = 'promo' and is_active and upper(promo_code) = upper(trim(p_promo))
       and (valid_from is null or p_date >= valid_from) and (valid_to is null or p_date <= valid_to);
    if found then promo_ok := true; p_disc := round(sub * ppct / 100.0, 2); end if;
  end if;
  use_promo := promo_ok and p_disc > o_disc;
  disc := greatest(o_disc, p_disc);
  return jsonb_build_object('rate_per_hour', round(sub * 60.0 / mins, 2), 'minutes', mins, 'subtotal', sub, 'discount', disc, 'total', sub - disc,
    'requires_payment', (sub - disc) > 0,
    'offer_label', case when o_label is not null and not use_promo then o_label end,
    'offer_percent', case when o_label is not null and not use_promo then o_pct end,
    'offers', case when o_label is not null and not use_promo then offs else '[]'::jsonb end,
    'promo_applied', use_promo, 'promo_label', case when use_promo then plabel end,
    'promo_error', case when p_promo is not null and length(trim(p_promo)) > 0 and not promo_ok then 'INVALID_PROMO' end);
end $$;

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
    'offers', coalesce((select jsonb_agg(jsonb_build_object('label', o.label, 'percent_off', o.percent_off, 'starts_on', o.starts_on, 'ends_on', o.ends_on) order by o.starts_on, o.percent_off desc)
                from public.offers o where o.is_active and (o.sport is null or o.sport = cs.sport) and o.ends_on >= public.ist_now()::date), '[]'::jsonb),
    'base_rate', coalesce((select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'base' and p.is_active), 0),
    'weekend_rate', (select p.amount from public.pricing_settings p where p.sport = cs.sport and p.kind = 'weekend' and p.is_active),
    'advance_percent', cs.advance_percent,
    'payment_mode', public.payment_mode()
  )), '{}'::jsonb) from public.court_settings cs
$$;

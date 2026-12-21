-- =====================================================================================
-- DEMO BOOKINGS: sample data so the slot grid and admin dashboard look like a busy week.
-- Paste into Supabase > SQL Editor and click Run. Safe to run again (it clears old demo data first).
-- Every demo booking is marked "DEMO BOOKING" and uses a "Demo ..." customer with a 90000 000xx mobile.
-- Remove it all with supabase/demo_bookings_remove.sql before going live.
-- =====================================================================================
delete from public.bookings where special_requests = 'DEMO BOOKING';
delete from public.customers c where c.phone like '900000%' and c.user_id is null
   and not exists (select 1 from public.bookings b where b.customer_id = c.id);

do $$
declare
  today date := public.ist_now()::date;
  r record; j jsonb; ok int := 0; skipped int := 0;
begin
  for r in
    select * from (values
      -- day offset, sport, game, start, slots (30 min each), customer, mobile, players
      (0, 'football',   'football',   '19:00'::time, 2, 'Demo Strikers FC',     '9000000001', 10),
      (0, 'football',   'cricket',    '21:00'::time, 4, 'Demo Box Cricket XI',  '9000000002', 12),
      (0, 'pickleball', 'pickleball', '18:30'::time, 2, 'Demo Priya',           '9000000003', 4),
      (1, 'football',   'football',   '06:00'::time, 2, 'Demo Morning Kickers', '9000000004', 10),
      (1, 'football',   'cricket',    '07:00'::time, 4, 'Demo Sunrise Cricket', '9000000005', 14),
      (1, 'football',   'football',   '18:00'::time, 2, 'Demo Office League',   '9000000006', 10),
      (1, 'football',   'football',   '20:00'::time, 3, 'Demo Strikers FC',     '9000000001', 10),
      (1, 'pickleball', 'pickleball', '07:00'::time, 1, 'Demo Rahul',           '9000000007', 2),
      (1, 'pickleball', 'pickleball', '19:00'::time, 3, 'Demo Priya',           '9000000003', 4),
      (2, 'football',   'cricket',    '15:00'::time, 3, 'Demo Box Cricket XI',  '9000000002', 12),
      (2, 'football',   'football',   '19:00'::time, 4, 'Demo Marina Juniors',  '9000000008', 14),
      (2, 'football',   'football',   '22:00'::time, 2, 'Demo Night Owls',      '9000000009', 10),
      (2, 'pickleball', 'pickleball', '17:30'::time, 2, 'Demo Anitha',          '9000000010', 4),
      (3, 'football',   'football',   '06:30'::time, 2, 'Demo Morning Kickers', '9000000004', 10),
      (3, 'football',   'cricket',    '10:00'::time, 6, 'Demo Corporate Cup',   '9000000011', 22),
      (3, 'football',   'football',   '18:00'::time, 2, 'Demo Office League',   '9000000006', 10),
      (3, 'pickleball', 'pickleball', '20:00'::time, 2, 'Demo Rahul',           '9000000007', 2),
      (4, 'football',   'football',   '19:30'::time, 2, 'Demo Strikers FC',     '9000000001', 10),
      (4, 'football',   'cricket',    '21:30'::time, 4, 'Demo Sunrise Cricket', '9000000005', 14),
      (5, 'football',   'football',   '08:00'::time, 4, 'Demo Marina Juniors',  '9000000008', 14),
      (5, 'football',   'cricket',    '14:00'::time, 4, 'Demo Box Cricket XI',  '9000000002', 12),
      (5, 'pickleball', 'pickleball', '09:00'::time, 2, 'Demo Anitha',          '9000000010', 4),
      (6, 'football',   'football',   '18:00'::time, 4, 'Demo Night Owls',      '9000000009', 10),
      (6, 'pickleball', 'pickleball', '18:00'::time, 2, 'Demo Priya',           '9000000003', 4)
    ) as t(d, sport, game, st, slots, name, phone, players)
  loop
    begin
      -- same rules as a real booking (coaching, overlaps, past times are all refused)
      j := public._create_booking(r.sport, today + r.d, r.st, r.slots, r.name, r.phone, null, r.players,
                                  'DEMO BOOKING', null, null, 'admin', true, false);
      update public.bookings set game = r.game where id = (j->>'id')::uuid;
      ok := ok + 1;
    exception when others then
      skipped := skipped + 1;   -- e.g. a time that has already passed today
    end;
  end loop;
  -- a few demo bookings already paid at the venue, one cancelled
  update public.bookings set payment_status = 'paid', paid_at = now()
   where special_requests = 'DEMO BOOKING' and payment_status = 'unpaid'
     and id in (select id from public.bookings where special_requests = 'DEMO BOOKING' order by start_ts limit 5);
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Demo: cancelled by customer'
   where id = (select id from public.bookings where special_requests = 'DEMO BOOKING' and status = 'confirmed' order by start_ts desc limit 1);
  raise notice 'Demo bookings created: %, skipped: %', ok, skipped;
end $$;

select b.ref, b.game, to_char(b.start_ts, 'Dy DD Mon HH12:MI AM') as starts, b.duration_minutes as mins, c.name, b.status, b.payment_status
  from public.bookings b join public.customers c on c.id = b.customer_id
 where b.special_requests = 'DEMO BOOKING' order by b.start_ts;

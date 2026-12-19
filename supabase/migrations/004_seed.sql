-- =====================================================================================
-- Starting configuration (NOT fake data: no bookings or customers are created).
-- Everything below can be changed from the admin dashboard afterwards.
-- =====================================================================================
insert into public.courts (slug, name, sport, sort_order) values
  ('football-turf', 'Football Turf', 'football', 1),
  ('pickleball-court-1', 'Pickleball Court', 'pickleball', 1)
on conflict (slug) do nothing;

-- Operating hours are PLACEHOLDERS (06:00–23:00): confirm them in Admin > Settings before going live.
insert into public.court_settings (sport, open_time, close_time, slot_minutes, min_slots, max_slots, advance_days, hold_minutes,
                                   cancel_cutoff_hours, refund_percent, coaching_enabled, coaching_start, coaching_end, terms) values
  ('football', '06:00', '23:00', 60, 1, 4, 30, 10, 24, 100, true, '16:00', '18:00',
   E'1. A booking is confirmed only after successful payment.\n2. Cancellations made at least 24 hours before the start time are eligible for a full refund; later cancellations are not refundable.\n3. Football coaching runs daily from 4:00 PM to 6:00 PM and the turf cannot be booked then.\n4. Please arrive 10 minutes early. Time lost by late arrival is not extended.\n5. Marina FC may cancel for weather, maintenance or tournaments, with a full refund.'),
  ('pickleball', '06:00', '23:00', 60, 1, 2, 30, 10, 2, 0, false, null, null,
   E'1. Pickleball reservations are currently free.\n2. Please cancel at least 2 hours ahead if you cannot attend, so others can play.\n3. Repeated no-shows may lead to booking restrictions.')
on conflict (sport) do nothing;

insert into public.pricing_settings (sport, kind, amount, label) values
  ('football', 'base', 2400, 'Football turf per hour'),
  ('pickleball', 'base', 0, 'Pickleball (free for now)')
on conflict do nothing;

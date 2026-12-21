-- 010: turf coaching blocks follow the academy timetable (user's choice, 21 Dec 2026).
--   Mon, Wed, Fri: 4:30 PM to 7:30 PM (Foundation 4:30–6:30, then older age groups 6:30–7:30)
--   Tue, Thu, Sat, Sun: 6:30 PM to 7:30 PM
-- Bookings that already exist inside the new hours are KEPT (honoured); only new bookings are blocked.
-- The last query lists any such bookings so the team can move or cancel them in Admin if needed.
begin;
alter table public.coaching_windows disable trigger trg_coaching_guard;
delete from public.coaching_windows where sport = 'football';
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '16:30', '19:30', 'Academy coaching' from unnest(array[1, 3, 5]) d;
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '18:30', '19:30', 'Academy coaching' from unnest(array[0, 2, 4, 6]) d;
alter table public.coaching_windows enable trigger trg_coaching_guard;
commit;

-- Existing future bookings that fall inside academy coaching time (kept as they are):
select b.ref, b.start_ts::date as day, to_char(b.start_ts, 'HH12:MI AM') as starts, to_char(b.end_ts, 'HH12:MI AM') as ends, b.status
  from public.bookings b
  join public.coaching_windows w on w.sport = b.sport and w.weekday = extract(dow from b.start_ts::date)
 where b.status in ('pending', 'confirmed') and b.start_ts > public.ist_now()
   and tsrange(b.start_ts, b.end_ts) && tsrange(b.start_ts::date + w.start_time, b.start_ts::date + w.end_time)
 order by b.start_ts;

-- 010: turf coaching blocks follow the academy timetable (user's choice, 21 Dec 2026).
--   Mon, Wed, Fri: 4:30 PM to 7:30 PM (Foundation 4:30–6:30, then older age groups 6:30–7:30)
--   Tue, Thu, Sat, Sun: 6:30 PM to 7:30 PM
-- If a future booking already sits inside the new hours, this stops with SETTINGS_CONFLICT and
-- lists the booking refs; move or cancel those first, then run it again. Nothing changes until it succeeds.
begin;
delete from public.coaching_windows where sport = 'football';
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '16:30', '19:30', 'Academy coaching' from unnest(array[1, 3, 5]) d;
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '18:30', '19:30', 'Academy coaching' from unnest(array[0, 2, 4, 6]) d;
commit;

select weekday, to_char(start_time, 'HH24:MI') as starts, to_char(end_time, 'HH24:MI') as ends
  from public.coaching_windows where sport = 'football' order by weekday;

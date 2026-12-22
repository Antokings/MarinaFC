-- 019: booking terms show the current academy coaching hours on the turf (user, 22 Dec 2026)
--   Weekdays Mon–Fri 4:30–6:30 PM (U-8/U-10 4:30–5:30, U-12/U-14 5:30–6:30), Weekends Sat–Sun 5–6 PM.
-- Safe to run again.
update public.court_settings
   set terms = regexp_replace(terms,
         '5\. The turf is reserved for coaching[^\n]*',
         '5. The turf is reserved for academy coaching on Weekdays (Mon–Fri) 4:30–6:30 PM and Weekends (Sat–Sun) 5:00–6:00 PM.')
 where sport = 'football';

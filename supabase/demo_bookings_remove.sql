-- Removes every demo booking and demo customer created by demo_bookings.sql. Real bookings are not touched.
delete from public.bookings where special_requests = 'DEMO BOOKING';
delete from public.customers c where c.phone like '900000%' and c.user_id is null
   and not exists (select 1 from public.bookings b where b.customer_id = c.id);
select 'Demo data removed' as result;

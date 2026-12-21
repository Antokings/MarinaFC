-- =====================================================================================
-- 009: blocking one half of the turf (e.g. a slot sold on TurfTown) must also clash with
-- an existing full-turf (7v7) booking at that time, because the 7v7 uses both halves.
-- =====================================================================================
create or replace function public.blocked_slots_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare refs text;
begin
  select string_agg(b.ref, ', ') into refs from public.bookings b
   where b.status in ('pending', 'confirmed') and (new.sport is null or b.sport = new.sport)
     and public._block_hits(new.court_id, b.court_id)
     and tsrange(b.start_ts, b.end_ts) && tsrange(new.start_ts, new.end_ts);
  if refs is not null then raise exception 'BLOCK_CONFLICT: existing bookings %', refs; end if;
  return new;
end $$;

-- 030: slot hold at "details" step (like cinema seat locking).
-- The customer's slot is now HELD (status 'pending', hold_minutes) as soon as they reach the details step;
-- players / notes are filled in afterwards with this function. The hold itself is unchanged.
create or replace function public.customer_update_hold(p_id uuid, p_players int, p_requests text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_players is null or p_players < 1 or p_players > 60 then raise exception 'INVALID_PLAYERS'; end if;
  if p_requests is not null and length(p_requests) > 500 then raise exception 'INVALID_INPUT'; end if;
  perform public.release_expired_holds();
  select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id
   where bk.id = p_id and c.user_id = auth.uid() for update of bk;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status <> 'pending' then raise exception 'HOLD_EXPIRED'; end if;
  update public.bookings set players = p_players, special_requests = nullif(trim(coalesce(p_requests, '')), '') where id = p_id;
  return public._booking_json(p_id);
end $$;
revoke all on function public.customer_update_hold(uuid, int, text) from public, anon;
grant execute on function public.customer_update_hold(uuid, int, text) to authenticated;

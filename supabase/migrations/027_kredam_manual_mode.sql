-- 027: Kredam MANUAL mode for slot sync. Kredam publishes no API / webhook (checked 23 Dec 2026): it links Playo, Hudle,
--   District, KheloMore and TurfTown through venue logins and its own dashboard, where "blocking a slot closes it
--   everywhere at once". So the site lists what staff must block / free in Kredam, and staff tick each item off.
--   Manual mode = sync switched on with NO webhook address. Webhook mode (026) still works if Kredam adds one later.
-- Run after 026. Safe to run again.

-- owner: switch the to-do list on or off (does not touch a saved webhook address unless turning it on)
create or replace function public.channel_set_manual(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  update public.channel_config set enabled = p_enabled, webhook_url = case when p_enabled then null else webhook_url end where id = 1;
  perform public._audit('channel.manual', 'channel_config', '1', jsonb_build_object('enabled', p_enabled));
  return public.channel_status();
end $$;
revoke all on function public.channel_set_manual(boolean) from public, anon;
grant execute on function public.channel_set_manual(boolean) to authenticated;

-- what staff still have to do in Kredam: pending events that started on THIS site or at the counter.
-- Events that came FROM a marketplace are skipped (Kredam already syncs those). A "taken" and a "released" for the same
-- booking and time cancel each other out, so a hold that expired never shows up.
create or replace function public.channel_todo() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', e.id, 'created_at', e.created_at, 'action', case when e.event = 'slot.taken' then 'block' else 'free' end,
      'origin', e.origin, 'ref', e.ref, 'sport', e.payload->>'sport', 'court', e.payload->>'court_name', 'size', e.payload->>'size',
      'start', e.payload->>'start', 'end', e.payload->>'end', 'note', e.payload->>'note') order by e.payload->>'start', e.id)
    from public.channel_events e
   where e.status in ('pending', 'failed') and e.event in ('slot.taken', 'slot.released')
     and e.origin in ('website', 'walk-in', 'admin-block')
     and not exists (select 1 from public.channel_events o
                      where o.status in ('pending', 'failed') and o.id <> e.id and o.ref is not distinct from e.ref
                        and o.event <> e.event and o.payload->>'start' = e.payload->>'start' and o.payload->>'court' is not distinct from e.payload->>'court')), '[]'::jsonb);
end $$;
revoke all on function public.channel_todo() from public, anon;
grant execute on function public.channel_todo() to authenticated;

-- staff: "done in Kredam" (also clears the cancelled-out pairs and marketplace-origin events that never needed action)
create or replace function public.channel_mark_done(p_ids bigint[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.channel_events set status = 'sent', sent_at = now(), last_error = null
   where id = any (coalesce(p_ids, '{}')) and status in ('pending', 'failed');
  get diagnostics n = row_count;
  perform public._audit('channel.done', 'channel_events', n::text, jsonb_build_object('ids', p_ids));
  return public.channel_status();
end $$;
revoke all on function public.channel_mark_done(bigint[]) from public, anon;
grant execute on function public.channel_mark_done(bigint[]) to authenticated;

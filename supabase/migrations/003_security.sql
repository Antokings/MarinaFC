-- =====================================================================================
-- Marina FC booking system: Row Level Security + function permissions
-- Customers never touch tables. They call a few read-only functions and the Edge Functions.
-- =====================================================================================
alter table public.courts               enable row level security;
alter table public.court_settings       enable row level security;
alter table public.pricing_settings     enable row level security;
alter table public.customers            enable row level security;
alter table public.bookings             enable row level security;
alter table public.blocked_slots        enable row level security;
alter table public.tournament_events    enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.admin_users          enable row level security;
alter table public.rate_limits          enable row level security;
alter table public.audit_log            enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;   -- narrowed by the policies below
grant usage on schema public to anon, authenticated;

-- admins (staff + owners): read operational data
create policy admin_read_bookings  on public.bookings            for select to authenticated using (public.is_admin());
create policy admin_read_customers on public.customers           for select to authenticated using (public.is_admin());
create policy admin_read_payments  on public.payment_transactions for select to authenticated using (public.is_admin());
create policy admin_read_audit     on public.audit_log           for select to authenticated using (public.is_admin());
create policy admin_read_courts    on public.courts              for select to authenticated using (public.is_admin());
create policy admin_read_settings  on public.court_settings      for select to authenticated using (public.is_admin());
create policy admin_read_pricing   on public.pricing_settings    for select to authenticated using (public.is_admin());
create policy admin_read_admins    on public.admin_users         for select to authenticated using (public.is_admin());

-- admins: manage availability (blocks, tournaments)
create policy admin_blocks_all on public.blocked_slots     for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy admin_tourn_all  on public.tournament_events for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- owners only: pricing, courts, operating rules (incl. the protected coaching window), admin users
create policy owner_pricing_w   on public.pricing_settings for all    to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_courts_w    on public.courts           for all    to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_settings_u  on public.court_settings   for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy owner_admins_w    on public.admin_users      for all    to authenticated using (public.is_owner()) with check (public.is_owner());

-- No bookings/customers/payments writes from the client at all: only through the functions below.
revoke insert, update, delete on public.bookings, public.customers, public.payment_transactions, public.audit_log, public.rate_limits from authenticated;
revoke insert, delete on public.court_settings from authenticated;

-- ---------- function permissions: deny by default, then grant exactly what each role needs ----------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' and p.proname !~ '^(gbt_|gist_)' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- public (read-only)
grant execute on function public.get_day_slots(text, date)               to anon, authenticated;
grant execute on function public.get_month_status(text, int, int)        to anon, authenticated;
grant execute on function public.get_quote(text, date, int, text)       to anon, authenticated, service_role;
grant execute on function public.get_public_config()                    to anon, authenticated;
grant execute on function public.lookup_booking(text, text)             to anon, authenticated;
-- row-level-security helpers
grant execute on function public.is_admin(), public.is_owner(), public.ist_now() to authenticated;
-- admin tools (each one re-checks is_admin() internally)
grant execute on function public.admin_create_booking(text, date, time, int, text, text, text, int, text, boolean) to authenticated;
grant execute on function public.admin_confirm_booking(uuid, boolean)    to authenticated;
grant execute on function public.admin_cancel_booking(uuid, text)        to authenticated;
grant execute on function public.admin_mark_refunded(uuid)               to authenticated;
grant execute on function public.admin_reschedule_booking(uuid, date, time) to authenticated;
grant execute on function public.admin_stats()                           to authenticated;
-- server only (Edge Functions use the service role)
grant execute on function public.create_booking_hold(text, date, time, int, text, text, text, int, text, text, text) to service_role;
grant execute on function public.release_hold(uuid)                      to service_role;
grant execute on function public.attach_payment_order(uuid, text, bigint) to service_role;
grant execute on function public.confirm_booking_payment(text, text, text, bigint, text, jsonb) to service_role;
grant execute on function public.fail_booking_payment(text, text, jsonb) to service_role;
grant execute on function public.check_rate_limit(text, int, int)        to service_role;
grant execute on function public.release_expired_holds()                 to service_role;
grant all on all tables in schema public to service_role;

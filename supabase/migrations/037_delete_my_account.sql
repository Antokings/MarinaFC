-- 037: a person can delete their own account (required by Google Play and the App Store for apps with sign-up).
-- Removes the login and the personal details; keeps what the club must keep for its books (bookings and payments, with the
-- customer shown as "Deleted user"). Staff accounts and people with upcoming bookings must be handled first.
create or replace function public.delete_my_account() returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare uid uuid := auth.uid(); em text;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if exists (select 1 from public.admin_users where user_id = uid) then raise exception 'ADMIN_ACCOUNT'; end if;
  if exists (select 1 from public.bookings b join public.customers c on c.id = b.customer_id
              where c.user_id = uid and b.status in ('confirmed', 'pending') and b.end_ts > now()) then
    raise exception 'HAS_UPCOMING_BOOKINGS';
  end if;
  em := lower(coalesce(public._my_email(), (select email from auth.users where id = uid), ''));

  -- customer record: keep the row (bookings and payments point at it) but drop who it was
  update public.customers set name = 'Deleted user', phone = 'deleted-' || left(replace(id::text, '-', ''), 10), email = null, user_id = null
   where user_id = uid;
  update public.payment_transactions set user_id = null where user_id = uid;

  -- parent side: stop being a guardian / linked parent; the club keeps the students
  if em <> '' then
    delete from public.student_guardians where lower(email) = em;
    delete from public.parent_link_requests where lower(email) = em;
    delete from public.leads where lower(email) = em;
  end if;

  delete from auth.users where id = uid;
  return jsonb_build_object('deleted', true);
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

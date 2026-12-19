-- Replace the email with the admin you created in Authentication → Users.
insert into public.admin_users (user_id, email, role)
select id, email, 'owner' from auth.users where email = 'owner@example.com'
on conflict (user_id) do update set role = excluded.role;

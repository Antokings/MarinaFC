-- 032: parents link their own children from the portal (24 Dec 2026)
--   * a logged-in parent sends "my child is <name>, born <date>, the phone you have for me is <phone>"
--   * name + date of birth + a guardian phone already on that child's record all match -> linked at once
--   * anything else waits as a request for the office (Admin -> Students -> Link requests), who link it to the right child
--   * a linked parent can update their child's medical notes
-- Nobody can link themselves to a child by guessing: all three details must match a child already on record.
-- Run after 031. Safe to run again.

create table if not exists public.parent_link_requests (
  id          uuid primary key default gen_random_uuid(),
  ref         text not null unique default ('PL-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6))),
  email       text not null,                       -- the parent's login email (lower case)
  parent_name text,
  phone       text,                                -- 10 digits
  child_name  text not null check (length(trim(child_name)) between 2 and 80),
  child_dob   date,
  relation    text,
  note        text check (note is null or length(note) <= 500),
  status      text not null default 'pending' check (status in ('pending', 'linked', 'rejected')),
  auto_linked boolean not null default false,
  student_id  uuid references public.students (id) on delete set null,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists parent_link_requests_email_idx on public.parent_link_requests (email);
alter table public.parent_link_requests enable row level security;
drop policy if exists plr_own   on public.parent_link_requests;
drop policy if exists plr_admin on public.parent_link_requests;
create policy plr_own   on public.parent_link_requests for select to authenticated using (email = public._my_email());
create policy plr_admin on public.parent_link_requests for select to authenticated using (public.is_admin());
revoke all on public.parent_link_requests from anon;
revoke insert, update, delete on public.parent_link_requests from authenticated;
grant select on public.parent_link_requests to authenticated;

create or replace function public._digits10(p text) returns text
language sql immutable as $$ select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10) $$;

-- the parent asks to be linked to a child
create or replace function public.parent_request_child_link(
  p_child_name text, p_dob date, p_phone text, p_relation text default null, p_parent_name text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare me text := public._my_email(); ph text := public._digits10(p_phone); cn text := trim(coalesce(p_child_name, ''));
        s public.students; n int; r public.parent_link_requests;
begin
  if me is null then raise exception 'NOT_LOGGED_IN'; end if;
  if length(cn) < 2 or length(cn) > 80 then raise exception 'INVALID_NAME'; end if;
  if p_dob is null or p_dob > current_date or p_dob < date '1990-01-01' then raise exception 'INVALID_DOB'; end if;
  if ph !~ '^[6-9][0-9]{9}$' then raise exception 'INVALID_PHONE'; end if;
  if not public.check_rate_limit('plink:' || me, 8, 3600) then raise exception 'RATE_LIMITED'; end if;

  -- a child that matches on all three details (name, date of birth, a guardian phone on record)
  select count(*) into n from public.students st
   where lower(trim(st.name)) = lower(cn) and st.dob = p_dob and st.status <> 'left'
     and exists (select 1 from public.student_guardians g where g.student_id = st.id and public._digits10(g.phone) = ph);
  if n = 1 then
    select st.* into s from public.students st
     where lower(trim(st.name)) = lower(cn) and st.dob = p_dob and st.status <> 'left'
       and exists (select 1 from public.student_guardians g where g.student_id = st.id and public._digits10(g.phone) = ph);
    insert into public.student_guardians (student_id, name, email, phone, relation)
    values (s.id, nullif(trim(p_parent_name), ''), me, ph, nullif(trim(p_relation), ''))
    on conflict (student_id, email) do nothing;
    insert into public.parent_link_requests (email, parent_name, phone, child_name, child_dob, relation, note, status, auto_linked, student_id, resolved_at)
    values (me, nullif(trim(p_parent_name), ''), ph, cn, p_dob, nullif(trim(p_relation), ''), nullif(trim(p_note), ''), 'linked', true, s.id, now()) returning * into r;
    perform public._audit('parent.linked', 'students', s.name, jsonb_build_object('email', me, 'auto', true));
    return jsonb_build_object('status', 'linked', 'student_id', s.id, 'child_name', s.name, 'ref', r.ref);
  end if;

  -- otherwise the office checks it (the same request is not queued twice)
  select * into r from public.parent_link_requests
   where email = me and status = 'pending' and lower(trim(child_name)) = lower(cn) and child_dob = p_dob limit 1;
  if not found then
    insert into public.parent_link_requests (email, parent_name, phone, child_name, child_dob, relation, note)
    values (me, nullif(trim(p_parent_name), ''), ph, cn, p_dob, nullif(trim(p_relation), ''), nullif(trim(p_note), '')) returning * into r;
  end if;
  return jsonb_build_object('status', 'pending', 'ref', r.ref);
end $$;
revoke all on function public.parent_request_child_link(text, date, text, text, text, text) from public, anon;
grant execute on function public.parent_request_child_link(text, date, text, text, text, text) to authenticated;

-- the office links a request to a child (or turns it down)
create or replace function public.admin_resolve_link_request(p_id uuid, p_student uuid default null, p_reject boolean default false)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.parent_link_requests; s public.students;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into r from public.parent_link_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'pending' then raise exception 'ALREADY_DONE'; end if;
  if p_reject then
    update public.parent_link_requests set status = 'rejected', resolved_at = now() where id = p_id;
    perform public._audit('parent.link_rejected', 'parent_link_requests', r.ref, '{}'::jsonb);
    return;
  end if;
  select * into s from public.students where id = p_student;
  if not found then raise exception 'CHOOSE_A_CHILD'; end if;
  insert into public.student_guardians (student_id, name, email, phone, relation)
  values (s.id, r.parent_name, r.email, r.phone, r.relation) on conflict (student_id, email) do nothing;
  update public.parent_link_requests set status = 'linked', student_id = s.id, resolved_at = now() where id = p_id;
  perform public._audit('parent.linked', 'students', s.name, jsonb_build_object('email', r.email, 'auto', false));
end $$;
revoke all on function public.admin_resolve_link_request(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_resolve_link_request(uuid, uuid, boolean) to authenticated;

-- a linked parent keeps the medical notes current
create or replace function public.parent_update_child_medical(p_student uuid, p_medical text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_guardian_of(p_student) then raise exception 'FORBIDDEN'; end if;
  if length(coalesce(p_medical, '')) > 500 then raise exception 'TOO_LONG'; end if;
  update public.students set medical = nullif(trim(p_medical), '') where id = p_student;
end $$;
revoke all on function public.parent_update_child_medical(uuid, text) from public, anon;
grant execute on function public.parent_update_child_medical(uuid, text) to authenticated;

-- 015: website academy registrations and enquiries are saved (user, 22 Dec 2026)
--   Anyone can send a form (no login). Only admins can read or change them.
--   The forms still open WhatsApp / email as before; this keeps a copy the team can track.
-- Run after 014. Safe to run again.

create table if not exists public.leads (
  id            uuid primary key default gen_random_uuid(),
  ref           text not null unique default ('L-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  kind          text not null check (kind in ('registration', 'enquiry')),
  status        text not null default 'new' check (status in ('new', 'contacted', 'trial', 'joined', 'closed')),
  name          text not null check (char_length(name) between 2 and 80),     -- player (registration) or the person asking (enquiry)
  parent_name   text,
  phone         text not null,
  whatsapp      text,
  email         text,
  subject       text,
  program       text,
  plan          text,                       -- preferred batch: weekday / weekend
  dob           date,
  gender        text,
  wants_trial   boolean not null default false,
  message       text,
  details       jsonb not null default '{}', -- every field of the form, as sent
  sent_via      text,
  notes         text,                       -- admin's notes
  student_id    uuid references public.students (id) on delete set null,
  contacted_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_status_idx on public.leads (status);

alter table public.leads enable row level security;
drop policy if exists admin_all on public.leads;
create policy admin_all on public.leads for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.leads from anon;
grant select, insert, update, delete on public.leads to authenticated;

-- public: send a registration or enquiry. Returns the reference number.
create or replace function public.submit_lead(p_kind text, p_data jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb := coalesce(p_data, '{}'); ph text; r text; nm text; pl text;
begin
  if p_kind not in ('registration', 'enquiry') then raise exception 'INVALID_INPUT'; end if;
  if coalesce(v->>'website', '') <> '' then return 'L-OK'; end if;                 -- honeypot field filled: a bot, quietly ignore
  if pg_column_size(v) > 8000 then raise exception 'INVALID_INPUT'; end if;
  nm := left(trim(coalesce(case p_kind when 'registration' then v->>'player' else v->>'name' end, '')), 80);
  ph := regexp_replace(coalesce(v->>'phone', ''), '[^0-9+]', '', 'g');
  if char_length(nm) < 2 then raise exception 'INVALID_NAME'; end if;
  if ph !~ '^(\+?91|0)?[6-9][0-9]{9}$' then raise exception 'INVALID_PHONE'; end if;
  if not public.check_rate_limit('lead:' || right(ph, 10), 5, 3600) or not public.check_rate_limit('lead:all', 300, 3600) then
    raise exception 'TOO_MANY_REQUESTS';
  end if;
  pl := case when coalesce(v->>'batch', '') ilike '%weekend%' then 'weekend' when coalesce(v->>'batch', '') ilike '%weekday%' then 'weekday' end;
  insert into public.leads (kind, name, parent_name, phone, whatsapp, email, subject, program, plan, dob, gender, wants_trial, message, details, sent_via)
  values (p_kind, nm, nullif(left(trim(coalesce(v->>'parent', '')), 80), ''), ph, nullif(left(regexp_replace(coalesce(v->>'whatsapp', ''), '[^0-9+]', '', 'g'), 15), ''),
          nullif(lower(left(trim(coalesce(v->>'email', '')), 120)), ''), nullif(left(coalesce(v->>'subject', ''), 80), ''), nullif(left(coalesce(v->>'program', ''), 80), ''),
          pl, case when coalesce(v->>'dob', '') ~ '^\d{4}-\d{2}-\d{2}$' then (v->>'dob')::date end, nullif(left(coalesce(v->>'gender', ''), 30), ''),
          coalesce(v->>'trial', '') in ('on', 'true', '1'), nullif(left(coalesce(v->>'message', v->>'notes', ''), 1000), ''),
          (select coalesce(jsonb_object_agg(key, left(value #>> '{}', 300)), '{}') from jsonb_each(v) where key <> 'website'),
          nullif(left(coalesce(v->>'via', ''), 20), ''))
  returning ref into r;
  return r;
end $$;
revoke all on function public.submit_lead(text, jsonb) from public;
grant execute on function public.submit_lead(text, jsonb) to anon, authenticated;

-- admin: a registration becomes a student (+ parent login if an email was given)
create or replace function public.admin_convert_lead(p_id uuid, p_plan text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.leads; sid uuid; prog text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into l from public.leads where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if l.student_id is not null then return l.student_id; end if;
  select id into prog from public.academy_programs where l.program is not null and l.program ilike name || '%' limit 1;
  insert into public.students (name, dob, gender, program_id, plan, joined_on, medical, notes)
  values (l.name, l.dob, case when l.gender in ('Boy', 'Girl') then l.gender end, coalesce(prog, 'foundation'),
          coalesce(nullif(p_plan, ''), l.plan, 'weekday'), (now() at time zone 'Asia/Kolkata')::date, nullif(l.details->>'medical', ''), null)
  returning id into sid;
  if l.email is not null then
    insert into public.student_guardians (student_id, name, email, phone, relation) values (sid, l.parent_name, l.email, coalesce(l.whatsapp, l.phone), 'Parent')
      on conflict do nothing;
  end if;
  update public.leads set student_id = sid, status = 'joined', updated_at = now() where id = p_id;
  perform public._audit('lead.joined', 'leads', l.ref, jsonb_build_object('student', sid));
  return sid;
end $$;
revoke all on function public.admin_convert_lead(uuid, text) from public, anon;
grant execute on function public.admin_convert_lead(uuid, text) to authenticated;

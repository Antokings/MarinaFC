-- 016: coach job applications from the public website (user, 22 Dec 2026)
--   Anyone can apply with a short description and a CV (PDF / Word / image, max 5 MB).
--   CVs go to a PRIVATE storage bucket: visitors can upload but never list or open files; only admins can open them.
--   Applications show in Admin → Enquiries (type "Job applications").
-- Run after 015. Safe to run again.

-- ---------- applications live with the other website leads ----------
alter table public.leads drop constraint if exists leads_kind_check;
alter table public.leads add constraint leads_kind_check check (kind in ('registration', 'enquiry', 'job'));
alter table public.leads add column if not exists role        text;
alter table public.leads add column if not exists resume_path text;

-- ---------- private CV bucket ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880,
        array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- visitors may only ADD a file, under applications/<random id>/ (no reading, listing, replacing or deleting)
drop policy if exists resumes_public_upload on storage.objects;
create policy resumes_public_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'resumes' and name ~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$');
drop policy if exists resumes_admin on storage.objects;
create policy resumes_admin on storage.objects for all to authenticated
  using (bucket_id = 'resumes' and public.is_admin()) with check (bucket_id = 'resumes' and public.is_admin());

-- ---------- submit_lead: now also takes job applications ----------
create or replace function public.submit_lead(p_kind text, p_data jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb := coalesce(p_data, '{}'); ph text; r text; nm text; pl text; cv text;
begin
  if p_kind not in ('registration', 'enquiry', 'job') then raise exception 'INVALID_INPUT'; end if;
  if coalesce(v->>'website', '') <> '' then return 'L-OK'; end if;                 -- honeypot field filled: a bot, quietly ignore
  if pg_column_size(v) > 8000 then raise exception 'INVALID_INPUT'; end if;
  nm := left(trim(coalesce(case p_kind when 'registration' then v->>'player' else v->>'name' end, '')), 80);
  ph := regexp_replace(coalesce(v->>'phone', ''), '[^0-9+]', '', 'g');
  if char_length(nm) < 2 then raise exception 'INVALID_NAME'; end if;
  if ph !~ '^(\+?91|0)?[6-9][0-9]{9}$' then raise exception 'INVALID_PHONE'; end if;
  if p_kind = 'job' and (coalesce(v->>'email', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or trim(coalesce(v->>'role', '')) = '' or trim(coalesce(v->>'licence', '')) = ''
                         or coalesce(v->>'experience', '') !~ '^\d{1,2}$' or trim(coalesce(v->>'area', '')) = '') then
    raise exception 'MISSING_FIELDS';
  end if;
  cv := nullif(v->>'resume_path', '');
  if cv is not null and cv !~ '^applications/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$' then raise exception 'INVALID_INPUT'; end if;
  if not public.check_rate_limit('lead:' || right(ph, 10), 5, 3600) or not public.check_rate_limit('lead:all', 300, 3600) then
    raise exception 'TOO_MANY_REQUESTS';
  end if;
  pl := case when coalesce(v->>'batch', '') ilike '%weekend%' then 'weekend' when coalesce(v->>'batch', '') ilike '%weekday%' then 'weekday' end;
  insert into public.leads (kind, name, parent_name, phone, whatsapp, email, subject, program, plan, dob, gender, wants_trial, message, details, sent_via, role, resume_path)
  values (p_kind, nm, nullif(left(trim(coalesce(v->>'parent', '')), 80), ''), ph, nullif(left(regexp_replace(coalesce(v->>'whatsapp', ''), '[^0-9+]', '', 'g'), 15), ''),
          nullif(lower(left(trim(coalesce(v->>'email', '')), 120)), ''), nullif(left(coalesce(v->>'subject', ''), 80), ''), nullif(left(coalesce(v->>'program', ''), 80), ''),
          pl, case when coalesce(v->>'dob', '') ~ '^\d{4}-\d{2}-\d{2}$' then (v->>'dob')::date end, nullif(left(coalesce(v->>'gender', ''), 30), ''),
          coalesce(v->>'trial', '') in ('on', 'true', '1'), nullif(left(coalesce(v->>'message', v->>'about', v->>'notes', ''), 1500), ''),
          (select coalesce(jsonb_object_agg(key, left(value #>> '{}', 1500)), '{}') from jsonb_each(v) where key not in ('website', 'resume_path')),
          nullif(left(coalesce(v->>'via', ''), 20), ''), nullif(left(coalesce(v->>'role', ''), 60), ''), cv)
  returning ref into r;
  return r;
end $$;
revoke all on function public.submit_lead(text, jsonb) from public;
grant execute on function public.submit_lead(text, jsonb) to anon, authenticated;

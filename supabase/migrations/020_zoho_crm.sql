-- 020: Zoho CRM sync (Marina FC org only, India data centre). User, 22 Dec 2026.
--   Website enquiries, academy registrations, coach applications -> Leads
--   Families (one per parent email)                                -> Accounts
--   Parents                                                        -> Contacts (linked to the family)
--   Students (enrolment: batch, monthly fee, status, fees due)    -> Deals (linked to family + parent)
--
-- One way: the website's database is the source; Zoho gets a copy within a minute.
-- Everything runs inside Postgres with the "http" extension. No Edge Function, no service role.
-- The Zoho Client ID, Client Secret and refresh token are kept ONLY in Supabase Vault
-- (names zoho_client_id, zoho_client_secret, zoho_refresh_token). The admin connects from
-- Admin -> Settings -> Zoho CRM; the browser never gets them back.
-- Every call carries the Marina FC org id, and the connection is refused unless Zoho says it is
-- that org, so nothing can land in another Zoho org the same login can open.
-- Run after 019. Safe to run again, but if you re-run it, re-run 021 and 022 after it (they extend these functions).

do $$ begin create extension if not exists http with schema extensions; exception when others then raise notice 'http extension: %', sqlerrm; end $$;

create table if not exists public.zoho_config (
  id            int primary key default 1 check (id = 1),
  org_id        text not null default '60081461217',          -- crm.zoho.in/crm/org60081461217
  accounts_url  text not null default 'https://accounts.zoho.in',
  api_url       text not null default 'https://www.zohoapis.in',
  enabled       boolean not null default false,
  org_name      text,
  connected_at  timestamptz,
  access_token  text,                                        -- short-lived (1 hour), refreshed automatically
  token_expires timestamptz,
  last_sync_at  timestamptz,
  last_error    text,
  updated_at    timestamptz not null default now()
);
insert into public.zoho_config (id) values (1) on conflict (id) do nothing;

-- which Zoho record each website record became
create table if not exists public.zoho_links (
  entity    text not null check (entity in ('lead', 'account', 'contact', 'deal')),
  local_key text not null,                 -- lead id / parent email / parent email / student id
  zoho_id   text not null,
  synced_at timestamptz not null default now(),
  primary key (entity, local_key)
);
-- waiting to be sent
create table if not exists public.zoho_queue (
  entity     text not null check (entity in ('lead', 'contact', 'deal')),
  local_key  text not null,
  queued_at  timestamptz not null default now(),
  attempts   int not null default 0,
  last_error text,
  primary key (entity, local_key)
);
alter table public.zoho_config enable row level security;
alter table public.zoho_links  enable row level security;
alter table public.zoho_queue  enable row level security;
revoke all on public.zoho_config, public.zoho_links, public.zoho_queue from anon, authenticated;

-- ---------- Vault helpers (server only) ----------
create or replace function public._zoho_secret(p_name text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into s using p_name;
  return nullif(trim(s), '');
end $$;
revoke all on function public._zoho_secret(text) from public, anon, authenticated;

create or replace function public._zoho_put_secret(p_name text, p_value text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid;
begin
  execute 'select id from vault.secrets where name = $1 order by created_at desc limit 1' into sid using p_name;
  if sid is null then perform vault.create_secret(p_value, p_name);
  else perform vault.update_secret(sid, p_value); end if;
end $$;
revoke all on function public._zoho_put_secret(text, text) from public, anon, authenticated;

create or replace function public._form(p jsonb) returns text language sql immutable as $$
  select string_agg(k || '=' || replace(replace(replace(replace(replace(v, '%', '%25'), '&', '%26'), '+', '%2B'), '=', '%3D'), ' ', '%20'), '&')
    from jsonb_each_text(p) as t(k, v)
$$;

-- ---------- OAuth ----------
create or replace function public._zoho_oauth(p_params jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1); r record; j jsonb;
begin
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000'); exception when others then null; end;
  select * into r from extensions.http(('POST', c.accounts_url || '/oauth/v2/token', array[]::extensions.http_header[],
      'application/x-www-form-urlencoded', public._form(p_params))::extensions.http_request);
  begin j := r.content::jsonb; exception when others then j := jsonb_build_object('error', left(coalesce(r.content, ''), 200)); end;
  if r.status not between 200 and 299 or j ? 'error' or not j ? 'access_token' then
    raise exception 'ZOHO_AUTH: %', coalesce(j->>'error', r.status::text);
  end if;
  return j;
end $$;
revoke all on function public._zoho_oauth(jsonb) from public, anon, authenticated;

create or replace function public._zoho_token() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1); j jsonb;
begin
  if c.access_token is not null and c.token_expires > now() + interval '2 minutes' then return c.access_token; end if;
  if public._zoho_secret('zoho_refresh_token') is null then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  j := public._zoho_oauth(jsonb_build_object('grant_type', 'refresh_token', 'refresh_token', public._zoho_secret('zoho_refresh_token'),
         'client_id', public._zoho_secret('zoho_client_id'), 'client_secret', public._zoho_secret('zoho_client_secret')));
  update public.zoho_config set access_token = j->>'access_token',
         token_expires = now() + make_interval(secs => coalesce((j->>'expires_in')::int, 3600)), updated_at = now() where id = 1;
  return j->>'access_token';
end $$;
revoke all on function public._zoho_token() from public, anon, authenticated;

-- one CRM API call; returns {status, body}
create or replace function public._zoho_call(p_method text, p_path text, p_body jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1); tok text := public._zoho_token(); r record; j jsonb;
begin
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000'); exception when others then null; end;
  select * into r from extensions.http((p_method, c.api_url || '/crm/v8' || p_path,
      array[extensions.http_header('Authorization', 'Zoho-oauthtoken ' || tok), extensions.http_header('X-CRM-ORG', c.org_id)],
      'application/json', coalesce(p_body::text, ''))::extensions.http_request);
  if r.status = 401 then   -- token revoked or expired early: forget it so the next run refreshes
    update public.zoho_config set access_token = null where id = 1;
  end if;
  begin j := nullif(r.content, '')::jsonb; exception when others then j := to_jsonb(left(r.content, 300)); end;
  return jsonb_build_object('status', r.status, 'body', coalesce(j, '{}'::jsonb));
end $$;
revoke all on function public._zoho_call(text, text, jsonb) from public, anon, authenticated;

-- create or update one record; drops a field Zoho rejects (e.g. a picklist value) and tries once more.
-- Returns the Zoho record id.
create or replace function public._zoho_save(p_entity text, p_key text, p_module text, p_rec jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare zid text := (select zoho_id from public.zoho_links where entity = p_entity and local_key = p_key);
        rec jsonb := p_rec; res jsonb; row1 jsonb; tries int := 0; bad text;
begin
  loop
    tries := tries + 1;
    if zid is not null then
      res := public._zoho_call('PUT', '/' || p_module, jsonb_build_object('data', jsonb_build_array(rec || jsonb_build_object('id', zid)), 'trigger', '[]'::jsonb));
    else
      res := public._zoho_call('POST', '/' || p_module, jsonb_build_object('data', jsonb_build_array(rec), 'trigger', '[]'::jsonb));
    end if;
    row1 := res #> '{body,data,0}';
    if row1->>'status' = 'success' then
      zid := coalesce(zid, row1 #>> '{details,id}');
      insert into public.zoho_links (entity, local_key, zoho_id) values (p_entity, p_key, zid)
        on conflict (entity, local_key) do update set zoho_id = excluded.zoho_id, synced_at = now();
      return zid;
    end if;
    exit when tries >= 3;
    bad := row1 #>> '{details,api_name}';
    if zid is not null and (row1->>'code' in ('INVALID_DATA', 'RECORD_NOT_FOUND') and (bad = 'id' or bad is null)
                            or (res->>'status')::int = 404) then
      zid := null; delete from public.zoho_links where entity = p_entity and local_key = p_key;   -- deleted in Zoho: make it again
    elsif row1->>'code' = 'MANDATORY_NOT_FOUND' and bad = 'Pipeline' and not rec ? 'Pipeline' then
      rec := rec || jsonb_build_object('Pipeline', 'Standard (Standard)');
    elsif row1->>'code' = 'INVALID_DATA' and bad is not null and rec ? bad and bad not in ('Last_Name', 'Account_Name', 'Deal_Name', 'Company') then
      rec := rec - bad;
    else
      exit;
    end if;
  end loop;
  raise exception 'ZOHO % %: %', p_module, coalesce(row1->>'code', res->>'status'),
    left(coalesce(row1->>'message', res #>> '{body,message}', res->>'body', ''), 200) || coalesce(' (' || (row1 #>> '{details,api_name}') || ')', '');
end $$;
revoke all on function public._zoho_save(text, text, text, jsonb) from public, anon, authenticated;

create or replace function public._jclean(p jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(p) t(k, v) where v <> 'null'::jsonb and v <> '""'::jsonb
$$;

-- ---------- what each record looks like in Zoho ----------
-- family (Account) + parent (Contact), keyed by the parent's email
create or replace function public._zoho_sync_contact(p_email text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare g record; kids text; acc text; nm text;
begin
  select max(sg.name) filter (where coalesce(trim(sg.name), '') <> '') as name, max(sg.phone) as phone, max(sg.relation) as relation
    into g from public.student_guardians sg where sg.email = lower(p_email);
  select string_agg(s.name, ', ' order by s.name) into kids
    from public.student_guardians sg join public.students s on s.id = sg.student_id where sg.email = lower(p_email);
  if kids is null then return null; end if;   -- no longer a parent of anyone
  nm := coalesce(g.name, split_part(p_email, '@', 1));
  acc := public._zoho_save('account', lower(p_email), 'Accounts', public._jclean(jsonb_build_object(
    'Account_Name', left(nm || ' family', 200), 'Phone', g.phone,
    'Description', 'Marina FC academy family. Players: ' || kids || '. Parent email: ' || lower(p_email))));
  return public._zoho_save('contact', lower(p_email), 'Contacts', public._jclean(jsonb_build_object(
    'Last_Name', left(nm, 80), 'Email', lower(p_email), 'Phone', g.phone, 'Mobile', g.phone,
    'Account_Name', jsonb_build_object('id', acc),
    'Description', 'Parent' || coalesce(' (' || g.relation || ')', '') || ' of ' || kids || '. From the Marina FC website.')));
end $$;
revoke all on function public._zoho_sync_contact(text) from public, anon, authenticated;

-- student enrolment (Deal)
create or replace function public._zoho_sync_deal(p_student uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare s record; bs public.business_settings := (select b from public.business_settings b where id = 1);
        par text; con text; acc text; fee numeric; due numeric; lastpaid date; age int;
begin
  select st.*, p.name as program_name into s from public.students st left join public.academy_programs p on p.id = st.program_id where st.id = p_student;
  if not found then return null; end if;
  select sg.email into par from public.student_guardians sg where sg.student_id = p_student order by sg.created_at limit 1;
  if par is not null then
    con := public._zoho_sync_contact(par);
    acc := (select zoho_id from public.zoho_links where entity = 'account' and local_key = par);
  end if;
  fee := coalesce(s.monthly_fee, case s.plan when 'weekend' then bs.weekend_fee else bs.weekday_fee end, 0);
  select coalesce(sum(f.total), 0) into due from public.fee_invoices f where f.student_id = p_student and f.status = 'unpaid';
  select max(f.paid_at at time zone 'Asia/Kolkata')::date into lastpaid from public.fee_invoices f where f.student_id = p_student and f.status = 'paid';
  age := case when s.dob is not null then extract(year from age((now() at time zone 'Asia/Kolkata')::date, s.dob))::int end;
  return public._zoho_save('deal', p_student::text, 'Deals', public._jclean(jsonb_build_object(
    'Deal_Name', left(s.name || ' – ' || coalesce(s.program_name, 'Academy') || ' (' || initcap(coalesce(s.plan, 'weekday')) || ')', 120),
    'Stage', case s.status when 'left' then 'Closed Lost' else 'Closed Won' end,
    'Closing_Date', to_char(s.joined_on, 'YYYY-MM-DD'),
    'Amount', fee,
    'Type', 'New Business',
    'Account_Name', case when acc is not null then jsonb_build_object('id', acc) end,
    'Contact_Name', case when con is not null then jsonb_build_object('id', con) end,
    'Description', concat_ws(E'\n',
      'Student: ' || s.name,
      'Status: ' || initcap(s.status),
      'Batch: ' || initcap(coalesce(s.plan, 'weekday')),
      'Programme: ' || coalesce(s.program_name, '-'),
      'Monthly fee: Rs ' || fee,
      'Date of birth: ' || coalesce(to_char(s.dob, 'DD Mon YYYY'), '-') || coalesce(' (age ' || age || ')', ''),
      'Gender: ' || coalesce(s.gender, '-'),
      'Joined on: ' || to_char(s.joined_on, 'DD Mon YYYY'),
      'Fees due: Rs ' || due,
      'Last paid on: ' || coalesce(to_char(lastpaid, 'DD Mon YYYY'), '-'),
      'Website ID: ' || s.id))));
end $$;
revoke all on function public._zoho_sync_deal(uuid) from public, anon, authenticated;

-- website form (Lead)
create or replace function public._zoho_sync_lead(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.leads; nm text;
begin
  select * into l from public.leads where id = p_id;
  if not found then return null; end if;
  nm := coalesce(l.parent_name, l.name);
  return public._zoho_save('lead', p_id::text, 'Leads', public._jclean(jsonb_build_object(
    'Last_Name', left(nm, 80),
    'Company', case l.kind when 'job' then 'Coach application' when 'registration' then 'Academy registration' else 'Website enquiry' end,
    'Designation', case l.kind when 'job' then left(l.role, 100) end,
    'Email', l.email, 'Phone', l.phone, 'Mobile', coalesce(l.whatsapp, l.phone),
    'Lead_Status', case l.status when 'new' then 'Not Contacted' when 'contacted' then 'Contacted'
                                 when 'trial' then 'Contact in Future' when 'joined' then 'Pre-Qualified' else 'Lost Lead' end,
    'Description', concat_ws(E'\n',
      'Ref: ' || l.ref || ' (' || case l.kind when 'job' then 'coach application' when 'registration' then 'academy registration' else 'enquiry' end || ')',
      'Status on website: ' || l.status,
      case when l.kind = 'registration' then 'Player: ' || l.name end,
      'Programme: ' || l.program, 'Batch: ' || l.plan,
      'Date of birth: ' || to_char(l.dob, 'DD Mon YYYY'), 'Gender: ' || l.gender,
      case when l.wants_trial then 'Wants a free trial' end,
      'Role: ' || l.role,
      'Licence: ' || (l.details->>'licence'), 'Experience: ' || (l.details->>'experience') || ' years', 'Area: ' || (l.details->>'area'),
      case when l.resume_path is not null then 'CV uploaded (open it in the website admin)' end,
      'Subject: ' || l.subject, 'Message: ' || l.message,
      'Received: ' || to_char(l.created_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH12:MI AM')))));
end $$;
revoke all on function public._zoho_sync_lead(uuid) from public, anon, authenticated;

-- ---------- queue ----------
create or replace function public._zoho_enqueue(p_entity text, p_key text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_key is null or not coalesce((select enabled from public.zoho_config where id = 1), false) then return; end if;
  insert into public.zoho_queue (entity, local_key) values (p_entity, p_key)
    on conflict (entity, local_key) do update set queued_at = now(), attempts = 0, last_error = null;
end $$;
revoke all on function public._zoho_enqueue(text, text) from public, anon, authenticated;

create or replace function public._zoho_trg() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end; o jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
begin
  begin
    if tg_table_name = 'leads' then
      perform public._zoho_enqueue('lead', n->>'id');
    elsif tg_table_name = 'students' then
      perform public._zoho_enqueue('deal', n->>'id');
    elsif tg_table_name = 'student_guardians' then
      perform public._zoho_enqueue('contact', n->>'email');
      perform public._zoho_enqueue('contact', o->>'email');
      perform public._zoho_enqueue('deal', coalesce(n->>'student_id', o->>'student_id'));
    elsif tg_table_name = 'fee_invoices' then
      perform public._zoho_enqueue('deal', n->>'student_id');
    end if;
  exception when others then raise warning 'zoho enqueue skipped: %', sqlerrm;   -- never block the website
  end;
  return null;
end $$;
drop trigger if exists trg_zoho on public.leads;
create trigger trg_zoho after insert or update on public.leads for each row execute function public._zoho_trg();
drop trigger if exists trg_zoho on public.students;
create trigger trg_zoho after insert or update on public.students for each row execute function public._zoho_trg();
drop trigger if exists trg_zoho on public.student_guardians;
create trigger trg_zoho after insert or update or delete on public.student_guardians for each row execute function public._zoho_trg();
drop trigger if exists trg_zoho on public.fee_invoices;
create trigger trg_zoho after insert or update on public.fee_invoices for each row execute function public._zoho_trg();

-- send what is waiting (cron every minute, and "Sync now")
create or replace function public.zoho_sync(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; done int := 0; failed int := 0;
begin
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then return jsonb_build_object('sent', 0, 'failed', 0); end if;
  if not pg_try_advisory_xact_lock(hashtext('mfc-zoho-sync')) then return jsonb_build_object('sent', 0, 'failed', 0, 'busy', true); end if;
  for q in select * from public.zoho_queue where attempts < 5
           order by case entity when 'contact' then 1 when 'deal' then 2 else 3 end, queued_at limit greatest(1, least(p_limit, 200)) loop
    begin
      case q.entity
        when 'lead'    then perform public._zoho_sync_lead(q.local_key::uuid);
        when 'contact' then perform public._zoho_sync_contact(q.local_key);
        when 'deal'    then perform public._zoho_sync_deal(q.local_key::uuid);
      end case;
      delete from public.zoho_queue where entity = q.entity and local_key = q.local_key and queued_at = q.queued_at;
      done := done + 1;
    exception when others then
      update public.zoho_queue set attempts = attempts + 1, last_error = left(sqlerrm, 300) where entity = q.entity and local_key = q.local_key;
      update public.zoho_config set last_error = left(sqlerrm, 300) where id = 1;
      failed := failed + 1;
      exit when sqlerrm like 'ZOHO_AUTH%' or sqlerrm like 'ZOHO_NOT_CONNECTED%';   -- no point trying the rest
    end;
  end loop;
  update public.zoho_config set last_sync_at = now(), last_error = case when failed = 0 then null else last_error end where id = 1;
  return jsonb_build_object('sent', done, 'failed', failed);
end $$;
revoke all on function public.zoho_sync(int) from public, anon, authenticated;

-- ---------- admin ----------
create or replace function public.zoho_status() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1);
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object(
    'connected', c.enabled and public._zoho_secret('zoho_refresh_token') is not null,
    'org_id', c.org_id, 'org_name', c.org_name, 'connected_at', c.connected_at,
    'last_sync_at', c.last_sync_at, 'last_error', c.last_error,
    'http_ready', to_regprocedure('extensions.http(extensions.http_request)') is not null,
    'waiting', (select count(*) from public.zoho_queue where attempts < 5),
    'failed', (select count(*) from public.zoho_queue where attempts >= 5),
    'failures', coalesce((select jsonb_agg(jsonb_build_object('entity', entity, 'error', last_error) order by queued_at desc)
                          from (select * from public.zoho_queue where attempts > 0 order by queued_at desc limit 5) x), '[]'),
    'linked', jsonb_build_object(
      'leads', (select count(*) from public.zoho_links where entity = 'lead'),
      'accounts', (select count(*) from public.zoho_links where entity = 'account'),
      'contacts', (select count(*) from public.zoho_links where entity = 'contact'),
      'deals', (select count(*) from public.zoho_links where entity = 'deal')));
end $$;
revoke all on function public.zoho_status() from public, anon;
grant execute on function public.zoho_status() to authenticated;

-- connect: the admin pastes the Self Client's Client ID, Client Secret and a fresh grant code.
-- All three go straight to Vault. Refused unless Zoho says the token belongs to the Marina FC org.
create or replace function public.zoho_connect(p_client_id text, p_client_secret text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb; org jsonb; res jsonb; want text := (select org_id from public.zoho_config where id = 1);
begin
  if not public.is_owner() then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(trim(p_client_id), '') !~ '^1000\.[A-Za-z0-9]{10,}$' or char_length(coalesce(trim(p_client_secret), '')) < 20
     or coalesce(trim(p_code), '') !~ '^1000\.[a-f0-9]+\.[a-f0-9]+$' then
    raise exception 'ZOHO_INPUT';
  end if;
  j := public._zoho_oauth(jsonb_build_object('grant_type', 'authorization_code', 'code', trim(p_code),
         'client_id', trim(p_client_id), 'client_secret', trim(p_client_secret)));
  if coalesce(j->>'refresh_token', '') = '' then raise exception 'ZOHO_AUTH: no refresh token'; end if;
  update public.zoho_config set access_token = j->>'access_token', token_expires = now() + make_interval(secs => coalesce((j->>'expires_in')::int, 3600)),
         api_url = coalesce(nullif(j->>'api_domain', ''), api_url), updated_at = now() where id = 1;
  -- which org is this?
  res := public._zoho_call('GET', '/org');
  org := res #> '{body,org,0}';
  if org is null or coalesce(org->>'zgid', '') <> want and coalesce(org->>'domain_name', '') <> 'org' || want then
    update public.zoho_config set access_token = null, token_expires = null where id = 1;
    raise exception 'ZOHO_WRONG_ORG: %', coalesce(org->>'company_name', res->>'status');
  end if;
  perform public._zoho_put_secret('zoho_client_id', trim(p_client_id));
  perform public._zoho_put_secret('zoho_client_secret', trim(p_client_secret));
  perform public._zoho_put_secret('zoho_refresh_token', j->>'refresh_token');
  update public.zoho_config set enabled = true, org_name = org->>'company_name', connected_at = now(), last_error = null where id = 1;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_connect(text, text, text) from public, anon;
grant execute on function public.zoho_connect(text, text, text) to authenticated;

create or replace function public.zoho_sync_now() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  update public.zoho_queue set attempts = 0 where attempts >= 5;    -- give failed ones another go
  r := public.zoho_sync(25);
  return public.zoho_status() || jsonb_build_object('sent', r->'sent');
end $$;
revoke all on function public.zoho_sync_now() from public, anon;
grant execute on function public.zoho_sync_now() to authenticated;

-- copy everything already on the website (safe to repeat: existing Zoho records are updated, not duplicated)
create or replace function public.zoho_copy_all() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  perform public._zoho_enqueue('lead', id::text) from public.leads;
  perform public._zoho_enqueue('contact', email) from (select distinct email from public.student_guardians) g;
  perform public._zoho_enqueue('deal', id::text) from public.students;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_copy_all() from public, anon;
grant execute on function public.zoho_copy_all() to authenticated;

create or replace function public.zoho_disconnect() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_owner() then raise exception 'NOT_ALLOWED'; end if;
  update public.zoho_config set enabled = false, access_token = null, token_expires = null, updated_at = now() where id = 1;
  delete from public.zoho_queue;
  if to_regclass('vault.secrets') is not null then
    execute 'delete from vault.secrets where name in (''zoho_client_id'', ''zoho_client_secret'', ''zoho_refresh_token'')';
  end if;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_disconnect() from public, anon;
grant execute on function public.zoho_disconnect() to authenticated;

-- every minute: send what is waiting
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mfc-zoho-sync';
    perform cron.schedule('mfc-zoho-sync', '* * * * *', 'select public.zoho_sync(50);');
  end if;
exception when others then raise notice 'pg_cron schedule skipped: %', sqlerrm;
end $$;

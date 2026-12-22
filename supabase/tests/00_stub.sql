-- Minimal stand-in for Supabase's built-in roles and auth schema (used ONLY for local testing)
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to service_role;
-- storage stand-in (buckets + objects) so migrations that set up buckets run locally
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean default false);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated;
alter table storage.buckets add column if not exists file_size_limit bigint;
alter table storage.buckets add column if not exists allowed_mime_types text[];
grant insert on storage.objects to anon;
-- stand-ins for Supabase Vault and the "http" extension (Razorpay tests)
create schema if not exists vault;
create table if not exists vault.decrypted_secrets (id uuid primary key default gen_random_uuid(), name text, decrypted_secret text, created_at timestamptz default now());
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
do $$ begin
  create type extensions.http_header as (field varchar, value varchar);
  create type extensions.http_request as (method text, uri varchar, headers extensions.http_header[], content_type varchar, content varchar);
  create type extensions.http_response as (status integer, content_type varchar, headers extensions.http_header[], content varchar);
exception when duplicate_object then null; end $$;
create table if not exists extensions.http_stub (method text, uri_like text, status int, content text, prio int default 0);
create table if not exists extensions.http_log (at timestamptz default clock_timestamp(), method text, uri text, auth text, content text);
create or replace function extensions.http_header(f varchar, v varchar) returns extensions.http_header language sql as $$ select row(f, v)::extensions.http_header $$;
create or replace function extensions.http_set_curlopt(a varchar, b varchar) returns boolean language sql as $$ select true $$;
alter table extensions.http_stub add column if not exists content_like text;
alter table extensions.http_log add column if not exists hdrs text;
create or replace function extensions.http(r extensions.http_request) returns extensions.http_response language plpgsql as $$
declare s extensions.http_stub;
begin
  insert into extensions.http_log (method, uri, auth, content, hdrs) values (r.method, r.uri, (r.headers[1]).value, r.content, (select string_agg(h.field || ': ' || h.value, '; ') from unnest(r.headers) h));
  select * into s from extensions.http_stub where method = r.method and r.uri like uri_like and (content_like is null or r.content like content_like) order by prio desc limit 1;
  if not found then return row(404, 'application/json', null, '{"error":{"description":"stub: no route"}}')::extensions.http_response; end if;
  return row(s.status, 'application/json', null, replace(s.content, '{{rand}}', substr(md5(random()::text), 1, 12)))::extensions.http_response;
end $$;
-- Vault write helpers (Zoho tests)
create or replace view vault.secrets as select id, name, decrypted_secret as secret, created_at from vault.decrypted_secrets;
create or replace function vault.create_secret(s text, n text) returns uuid language sql as $$ insert into vault.decrypted_secrets(name, decrypted_secret) values (n, s) returning id $$;
create or replace function vault.update_secret(i uuid, s text) returns void language sql as $$ update vault.decrypted_secrets set decrypted_secret = s where id = i $$;

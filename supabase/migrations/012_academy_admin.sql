-- 012: academy side of the admin portal (and the data the parent portal will read)
--   students + their parents' emails, photos and progress documents (private files),
--   monthly fee invoices, news & offers for the website / parent portal, invoice settings,
--   and "no-show" marking for bookings.
-- Parents never get admin rights: a parent sees only rows linked to a child whose guardian email
-- equals the email they log in with. Safe to run more than once.

-- ---------- helpers ----------
create or replace function public._my_email() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select lower(email) from auth.users where id = auth.uid()
$$;

-- ---------- programmes (fees editable in admin) ----------
create table if not exists public.academy_programs (
  id          text primary key,
  name        text not null,
  ages        text,
  monthly_fee numeric(10,2) not null default 0 check (monthly_fee >= 0),
  sort_order  int not null default 0,
  is_active   boolean not null default true
);
insert into public.academy_programs (id, name, ages, sort_order) values
  ('foundation', 'Foundation Pathway', 'U-5 to U-8', 1),
  ('developmental', 'Developmental Pathway', 'U-9 to U-10', 2),
  ('advanced', 'Advanced Competitive Pathway', 'U-11 to U-14', 3),
  ('competitive', 'Competitive Pathway', '15 to 18 years', 4)
on conflict (id) do nothing;

-- ---------- students and guardians ----------
create table if not exists public.students (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 80),
  dob         date,
  gender      text,
  program_id  text references public.academy_programs (id),
  batch       text,
  time_slot   text,
  monthly_fee numeric(10,2) check (monthly_fee is null or monthly_fee >= 0),   -- null = programme fee
  joined_on   date not null default (now() at time zone 'Asia/Kolkata')::date,
  status      text not null default 'active' check (status in ('active', 'paused', 'left')),
  medical     text,
  notes       text,
  created_at  timestamptz not null default now()
);
create table if not exists public.student_guardians (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  name       text,
  email      text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone      text,
  relation   text,
  created_at timestamptz not null default now(),
  unique (student_id, email)
);
create index if not exists student_guardians_email_idx on public.student_guardians (lower(email));
create or replace function public.guardian_email_lower() returns trigger language plpgsql as $$
begin new.email := lower(trim(new.email)); return new; end $$;
drop trigger if exists trg_guardian_email on public.student_guardians;
create trigger trg_guardian_email before insert or update on public.student_guardians for each row execute function public.guardian_email_lower();

create or replace function public.is_guardian_of(p_student uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.student_guardians g where g.student_id = p_student and g.email = public._my_email())
$$;

-- ---------- photos and documents (files live in the private "academy" storage bucket) ----------
create table if not exists public.media (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('photo', 'document')),
  title       text not null,
  description text,
  period      text,                     -- documents: e.g. "Oct – Dec 2026"
  taken_on    date,
  file_path   text not null unique,     -- path inside the "academy" bucket
  mime        text,
  size_bytes  bigint,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
create table if not exists public.media_students (
  media_id   uuid not null references public.media (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  primary key (media_id, student_id)
);

-- ---------- monthly fee invoices ----------
create sequence if not exists public.fee_invoice_seq;
create table if not exists public.fee_invoices (
  id              uuid primary key default gen_random_uuid(),
  number          text not null unique default ('MFC-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-' || lpad(nextval('public.fee_invoice_seq')::text, 5, '0')),
  student_id      uuid not null references public.students (id) on delete restrict,
  period_month    date not null,         -- first day of the month billed
  description     text not null,
  amount          numeric(10,2) not null check (amount >= 0),
  gst_percent     numeric(5,2) not null default 0,
  gst_amount      numeric(10,2) not null default 0,
  total           numeric(10,2) not null,
  due_date        date,
  status          text not null default 'unpaid' check (status in ('unpaid', 'paid', 'cancelled')),
  paid_at         timestamptz,
  paid_via        text check (paid_via is null or paid_via in ('cash', 'upi', 'card', 'bank', 'online')),
  payment_ref     text,
  zoho_invoice_no text,
  notes           text,
  created_at      timestamptz not null default now()
);
create unique index if not exists fee_invoices_one_per_month on public.fee_invoices (student_id, period_month) where status <> 'cancelled';

-- ---------- invoice / business details ----------
create table if not exists public.business_settings (
  id             int primary key default 1 check (id = 1),
  legal_name     text not null default 'Marina Football Club',
  address        text not null default 'Azhwancherry, Mugalivakkam, Chennai, Tamil Nadu',
  phone          text default '+91 91761 27400',
  email          text default 'support@marinafootballclub.com',
  gstin          text,
  gst_percent    numeric(5,2) not null default 0,
  fee_due_day    int not null default 5 check (fee_due_day between 1 and 28),
  invoice_footer text default 'Thank you for training with Marina FC.'
);
insert into public.business_settings (id) values (1) on conflict (id) do nothing;

-- ---------- news, tournaments and offers ----------
create table if not exists public.announcements (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  body         text,
  kind         text not null default 'news' check (kind in ('tournament', 'corporate', 'offer', 'event', 'news')),
  audience     text not null default 'both' check (audience in ('website', 'parents', 'both')),
  image_url    text,
  link_url     text,
  starts_on    date,
  ends_on      date,
  is_published boolean not null default true,
  pinned       boolean not null default false,
  created_at   timestamptz not null default now()
);

-- ---------- bookings: no-show ----------
alter table public.bookings add column if not exists no_show    boolean not null default false;
alter table public.bookings add column if not exists no_show_at timestamptz;

-- ---------- functions ----------
create or replace function public.admin_mark_no_show(p_id uuid, p_value boolean default true) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into b from public.bookings where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if b.status <> 'confirmed' then raise exception 'INVALID_STATE'; end if;
  update public.bookings set no_show = p_value, no_show_at = case when p_value then now() end where id = p_id;
  perform public._audit(case when p_value then 'booking.no_show' else 'booking.no_show_undo' end, 'booking', b.ref, null);
  return public._booking_json(p_id);
end $$;

-- create this month's (or any month's) fee invoices for every active student that doesn't have one yet
create or replace function public.admin_generate_fee_invoices(p_month date) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare bs public.business_settings; m date := date_trunc('month', p_month)::date; n int := 0; s record; amt numeric; gst numeric;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into bs from public.business_settings where id = 1;
  for s in select st.*, p.name as pname, p.monthly_fee as pfee from public.students st left join public.academy_programs p on p.id = st.program_id
            where st.status = 'active' and st.joined_on <= (m + interval '1 month - 1 day')::date
              and not exists (select 1 from public.fee_invoices f where f.student_id = st.id and f.period_month = m and f.status <> 'cancelled') loop
    amt := coalesce(s.monthly_fee, s.pfee, 0);
    continue when amt <= 0;
    gst := round(amt * bs.gst_percent / 100.0, 2);
    insert into public.fee_invoices (student_id, period_month, description, amount, gst_percent, gst_amount, total, due_date)
    values (s.id, m, coalesce(s.pname, 'Academy') || ' coaching fee – ' || to_char(m, 'FMMonth YYYY'), amt, bs.gst_percent, gst, amt + gst,
            m + (bs.fee_due_day - 1));
    n := n + 1;
  end loop;
  perform public._audit('fees.generate', 'fee_invoices', to_char(m, 'YYYY-MM'), jsonb_build_object('created', n));
  return n;
end $$;

create or replace function public.admin_mark_invoice_paid(p_id uuid, p_via text, p_ref text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.fee_invoices;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_via not in ('cash', 'upi', 'card', 'bank', 'online') then raise exception 'INVALID_INPUT'; end if;
  select * into f from public.fee_invoices where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
  update public.fee_invoices set status = 'paid', paid_at = now(), paid_via = p_via, payment_ref = nullif(trim(coalesce(p_ref, '')), '') where id = p_id;
  perform public._audit('fees.paid', 'fee_invoice', f.number, jsonb_build_object('via', p_via, 'total', f.total));
end $$;

-- public website: published news for the website
create or replace function public.get_announcements(p_audience text default 'website') returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body, 'kind', a.kind, 'image_url', a.image_url,
           'link_url', a.link_url, 'starts_on', a.starts_on, 'ends_on', a.ends_on, 'pinned', a.pinned)
         order by a.pinned desc, coalesce(a.starts_on, a.created_at::date) desc), '[]'::jsonb)
    from public.announcements a
   where a.is_published
     and (a.audience = 'both' or a.audience = case when p_audience = 'parents' and public._my_email() is not null then 'parents' else 'website' end)
     and (a.ends_on is null or a.ends_on >= (now() at time zone 'Asia/Kolkata')::date)
$$;

-- ---------- security ----------
alter table public.academy_programs  enable row level security;
alter table public.students          enable row level security;
alter table public.student_guardians enable row level security;
alter table public.media             enable row level security;
alter table public.media_students    enable row level security;
alter table public.fee_invoices      enable row level security;
alter table public.business_settings enable row level security;
alter table public.announcements     enable row level security;

revoke all on public.academy_programs, public.students, public.student_guardians, public.media, public.media_students,
              public.fee_invoices, public.business_settings, public.announcements from anon, authenticated;
grant select, insert, update, delete on public.academy_programs, public.students, public.student_guardians, public.media,
              public.media_students, public.fee_invoices, public.announcements to authenticated;
grant select, update on public.business_settings to authenticated;
grant usage on sequence public.fee_invoice_seq to authenticated;

do $$ declare t text; begin
  foreach t in array array['academy_programs', 'students', 'student_guardians', 'media', 'media_students', 'fee_invoices', 'announcements', 'business_settings'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
-- parents: read-only, own children only
drop policy if exists parent_read on public.students;
create policy parent_read on public.students for select to authenticated using (public.is_guardian_of(id));
drop policy if exists parent_read on public.student_guardians;
create policy parent_read on public.student_guardians for select to authenticated using (public.is_guardian_of(student_id));
drop policy if exists parent_read on public.media_students;
create policy parent_read on public.media_students for select to authenticated using (public.is_guardian_of(student_id));
drop policy if exists parent_read on public.media;
create policy parent_read on public.media for select to authenticated
  using (exists (select 1 from public.media_students ms where ms.media_id = id and public.is_guardian_of(ms.student_id)));
drop policy if exists parent_read on public.fee_invoices;
create policy parent_read on public.fee_invoices for select to authenticated using (public.is_guardian_of(student_id));
drop policy if exists parent_read on public.academy_programs;
create policy parent_read on public.academy_programs for select to authenticated using (true);
drop policy if exists parent_read on public.business_settings;
create policy parent_read on public.business_settings for select to authenticated using (true);

revoke all on function public._my_email() from public, anon;
revoke all on function public.is_guardian_of(uuid) from public, anon;
grant execute on function public._my_email(), public.is_guardian_of(uuid) to authenticated;
revoke all on function public.admin_mark_no_show(uuid, boolean), public.admin_generate_fee_invoices(date), public.admin_mark_invoice_paid(uuid, text, text) from public, anon;
grant execute on function public.admin_mark_no_show(uuid, boolean), public.admin_generate_fee_invoices(date), public.admin_mark_invoice_paid(uuid, text, text) to authenticated;
grant execute on function public.get_announcements(text) to anon, authenticated;

-- ---------- private file storage for photos and documents ----------
insert into storage.buckets (id, name, public) values ('academy', 'academy', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('news', 'news', true) on conflict (id) do nothing;
drop policy if exists academy_admin_all on storage.objects;
create policy academy_admin_all on storage.objects for all to authenticated
  using (bucket_id in ('academy', 'news') and public.is_admin()) with check (bucket_id in ('academy', 'news') and public.is_admin());
drop policy if exists academy_parent_read on storage.objects;
create policy academy_parent_read on storage.objects for select to authenticated
  using (bucket_id = 'academy' and exists (
    select 1 from public.media m join public.media_students ms on ms.media_id = m.id
     where m.file_path = storage.objects.name and public.is_guardian_of(ms.student_id)));

-- ---------- owner adds / removes admin logins (the person must have signed up on the site first) ----------
create or replace function public.owner_set_admin(p_email text, p_role text default 'staff') returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid; e text := lower(trim(p_email));
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  if p_role is null then
    if e = public._my_email() then raise exception 'CANNOT_REMOVE_SELF'; end if;
    delete from public.admin_users where lower(email) = e;
    perform public._audit('admin.remove', 'admin_users', e, null);
    return 'removed';
  end if;
  if p_role not in ('owner', 'staff') then raise exception 'INVALID_INPUT'; end if;
  select id into u from auth.users where lower(email) = e;
  if u is null then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.admin_users (user_id, email, role) values (u, e, p_role)
    on conflict (user_id) do update set role = excluded.role, email = excluded.email;
  perform public._audit('admin.set', 'admin_users', e, jsonb_build_object('role', p_role));
  return p_role;
end $$;
revoke all on function public.owner_set_admin(text, text) from public, anon;
grant execute on function public.owner_set_admin(text, text) to authenticated;

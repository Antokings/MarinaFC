-- 014: academy batches, fees, automatic monthly invoices and fee reminders (user, 22 Dec 2026)
--   Weekday batch  Mon–Fri: U-8 & U-10 4:30–5:30 PM, U-12 & U-14 5:30–6:30 PM   ₹3,500 / month
--   Weekend batch  Sat–Sun: 5:00–6:00 PM (separate batch)                        ₹2,500 / month
--   No GST. Invoice raised on the 1st of every month, payable by the 10th.
--   Reminders to parents on the 5th, 7th and 10th (parent app now; email and WhatsApp when connected).
--   Turf coaching blocks follow the new class times: Mon–Fri 4:30–6:30 PM, Sat–Sun 5–6 PM.
-- Run after 013. Safe to run again.

-- ---------- settings ----------
alter table public.business_settings add column if not exists weekday_fee   numeric(10,2) not null default 3500;
alter table public.business_settings add column if not exists weekend_fee   numeric(10,2) not null default 2500;
alter table public.business_settings add column if not exists reminder_days int[] not null default '{5,7,10}';
alter table public.business_settings add column if not exists auto_invoice  boolean not null default true;
update public.business_settings set fee_due_day = 10, gst_percent = 0 where id = 1 and fee_due_day = 5;

-- ---------- which batch a student is in ----------
alter table public.students add column if not exists plan text not null default 'weekday';
-- a child is in ONE batch: weekday or weekend (user, 22 Dec 2026)
alter table public.students drop constraint if exists students_plan_check;
update public.students set plan = 'weekday' where plan not in ('weekday', 'weekend');
alter table public.students add constraint students_plan_check check (plan in ('weekday', 'weekend'));

create or replace function public.plan_label(p_plan text) returns text language sql immutable as $$
  select case p_plan when 'weekend' then 'Weekend batch (Sat–Sun)' else 'Weekday batch (Mon–Fri)' end
$$;

-- ---------- monthly invoices ----------
create table if not exists public.academy_month_runs (
  month   date primary key,
  created int not null default 0,
  ran_at  timestamptz not null default now(),
  ran_by  text
);

create or replace function public._generate_fee_invoices(m date) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare bs public.business_settings; n int := 0; s record; amt numeric; gst numeric;
begin
  m := date_trunc('month', m)::date;
  select * into bs from public.business_settings where id = 1;
  for s in select st.* from public.students st
            where st.status = 'active' and st.joined_on <= (m + interval '1 month - 1 day')::date
              and not exists (select 1 from public.fee_invoices f where f.student_id = st.id and f.period_month = m and f.status <> 'cancelled') loop
    amt := coalesce(s.monthly_fee, case s.plan when 'weekend' then bs.weekend_fee else bs.weekday_fee end, 0);
    continue when amt <= 0;
    gst := round(amt * bs.gst_percent / 100.0, 2);
    insert into public.fee_invoices (student_id, period_month, description, amount, gst_percent, gst_amount, total, due_date)
    values (s.id, m, 'Academy fee – ' || public.plan_label(s.plan) || ' – ' || to_char(m, 'FMMonth YYYY'), amt, bs.gst_percent, gst, amt + gst,
            m + (bs.fee_due_day - 1));
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.admin_generate_fee_invoices(p_month date) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  n := public._generate_fee_invoices(p_month);
  insert into public.academy_month_runs (month, created, ran_by) values (date_trunc('month', p_month)::date, n, 'admin')
    on conflict (month) do update set created = academy_month_runs.created + excluded.created, ran_at = now();
  perform public._audit('fees.generate', 'fee_invoices', to_char(p_month, 'YYYY-MM'), jsonb_build_object('created', n));
  return n;
end $$;

-- ---------- reminders ----------
create table if not exists public.fee_reminders (
  id         uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.fee_invoices (id) on delete cascade,
  remind_on  date not null,
  channel    text not null default 'app' check (channel in ('app', 'email', 'whatsapp')),
  status     text not null default 'sent' check (status in ('pending', 'sent', 'failed')),
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (invoice_id, remind_on, channel)
);
alter table public.fee_reminders enable row level security;
drop policy if exists admin_all on public.fee_reminders;
create policy admin_all on public.fee_reminders for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists parent_read on public.fee_reminders;
create policy parent_read on public.fee_reminders for select to authenticated
  using (exists (select 1 from public.fee_invoices f where f.id = invoice_id and public.is_guardian_of(f.student_id)));
alter table public.academy_month_runs enable row level security;
drop policy if exists admin_all on public.academy_month_runs;
create policy admin_all on public.academy_month_runs for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.fee_reminders, public.academy_month_runs from anon;
grant select, insert, update, delete on public.fee_reminders, public.academy_month_runs to authenticated;

/*
 * The daily academy job (idempotent; safe to call any number of times):
 *   1. on/after the 1st: raise this month's invoices once (if auto_invoice is on)
 *   2. on each reminder day (5th, 7th, 10th) that has arrived this month: one reminder per unpaid invoice
 * Runs from pg_cron when available, and also whenever the admin or a parent opens their portal,
 * so it works even without a scheduler.
 */
create or replace function public.academy_tick(p_today date default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare bs public.business_settings; d date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
        m date := date_trunc('month', d)::date; created int := 0; reminded int := 0; rd int; n int;
begin
  if p_today is not null and auth.uid() is not null and not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into bs from public.business_settings where id = 1;
  if bs.auto_invoice and not exists (select 1 from public.academy_month_runs r where r.month = m) then
    created := public._generate_fee_invoices(m);
    insert into public.academy_month_runs (month, created, ran_by) values (m, created, 'auto') on conflict (month) do nothing;
  end if;
  foreach rd in array bs.reminder_days loop
    continue when rd > extract(day from d);
    insert into public.fee_reminders (invoice_id, remind_on, channel)
    select f.id, m + (rd - 1), 'app' from public.fee_invoices f
     where f.status = 'unpaid' and f.period_month <= m and f.created_at::date <= m + (rd - 1)
    on conflict do nothing;
    get diagnostics n = row_count; reminded := reminded + n;
  end loop;
  return jsonb_build_object('invoices_created', created, 'reminders_added', reminded);
end $$;

-- parent: unread reminders for their unpaid fees, and mark them read
create or replace function public.parent_reminders() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'remind_on', r.remind_on, 'invoice_id', f.id, 'number', f.number, 'total', f.total,
                  'due_date', f.due_date, 'student', s.name, 'period_month', f.period_month) order by r.remind_on desc), '[]')
    from public.fee_reminders r join public.fee_invoices f on f.id = r.invoice_id join public.students s on s.id = f.student_id
   where r.channel = 'app' and r.read_at is null and f.status = 'unpaid' and public.is_guardian_of(f.student_id)
$$;
create or replace function public.parent_dismiss_reminders() returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.fee_reminders r set read_at = now()
    from public.fee_invoices f where f.id = r.invoice_id and r.read_at is null and public.is_guardian_of(f.student_id)
$$;

revoke all on function public._generate_fee_invoices(date) from public, anon, authenticated;
revoke all on function public.academy_tick(date), public.parent_reminders(), public.parent_dismiss_reminders() from public, anon;
grant execute on function public.academy_tick(date), public.parent_reminders(), public.parent_dismiss_reminders() to authenticated;
grant execute on function public.plan_label(text) to anon, authenticated;

-- daily at 00:05 India time (18:35 UTC), only if pg_cron is enabled (Database > Extensions)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('marina-academy-daily', '35 18 * * *', $c$select public.academy_tick()$c$);
  end if;
end $$;

-- ---------- turf coaching blocks follow the new class times ----------
begin;
alter table public.coaching_windows disable trigger trg_coaching_guard;
delete from public.coaching_windows where sport = 'football';
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '16:30', '18:30', 'Academy coaching' from unnest(array[1, 2, 3, 4, 5]) d;
insert into public.coaching_windows (sport, weekday, start_time, end_time, label)
select 'football', d, '17:00', '18:00', 'Academy coaching' from unnest(array[0, 6]) d;
alter table public.coaching_windows enable trigger trg_coaching_guard;
commit;

-- Existing future bookings inside the new coaching time (kept as they are; move or cancel them in Admin if needed):
select b.ref, b.start_ts::date as day, to_char(b.start_ts, 'HH12:MI AM') as starts, to_char(b.end_ts, 'HH12:MI AM') as ends, b.status
  from public.bookings b
  join public.coaching_windows w on w.sport = b.sport and w.weekday = extract(dow from b.start_ts::date)
 where b.status in ('pending', 'confirmed') and b.start_ts > public.ist_now()
   and tsrange(b.start_ts, b.end_ts) && tsrange(b.start_ts::date + w.start_time, b.start_ts::date + w.end_time)
 order by b.start_ts;

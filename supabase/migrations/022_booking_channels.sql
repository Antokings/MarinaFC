-- 022: bookings from other apps (Playo, District, TurfTown, Hudle) + every turf/court booking to Zoho CRM. User, 22 Dec 2026.
--   None of those apps gives venues an open API yet, so staff enter a booking made there in Admin -> Bookings -> New booking,
--   choosing where it came from. It blocks the slot on the website at once (same no-overlap rule as every booking).
--   Every confirmed booking (website, walk-in or another app) and its cancellation goes to Zoho CRM:
--   customer -> Contacts, booking -> Deals ("Turf booking …", amount, date, source in the description).
-- Run after 021. Safe to run again.

alter table public.bookings add column if not exists source       text;
alter table public.bookings add column if not exists external_ref text;
update public.bookings set source = case created_by when 'admin' then 'walk-in' else 'website' end where source is null;
alter table public.bookings alter column source set default 'website';
alter table public.bookings drop constraint if exists bookings_source_check;
alter table public.bookings add constraint bookings_source_check check (source in ('website', 'walk-in', 'playo', 'district', 'turftown', 'hudle', 'other'));
create or replace function public._booking_source_default() returns trigger language plpgsql as $$
begin
  if new.source is null or (tg_op = 'INSERT' and new.source = 'website' and new.created_by = 'admin') then new.source := case new.created_by when 'admin' then 'walk-in' else 'website' end; end if;
  return new;
end $$;
drop trigger if exists trg_booking_source on public.bookings;
create trigger trg_booking_source before insert on public.bookings for each row execute function public._booking_source_default();

alter table public.zoho_links drop constraint if exists zoho_links_entity_check;
alter table public.zoho_links add constraint zoho_links_entity_check
  check (entity in ('lead', 'account', 'contact', 'deal', 'customer', 'booking', 'books_contact', 'books_invoice', 'books_payment', 'books_void', 'books_refund'));
alter table public.zoho_queue drop constraint if exists zoho_queue_entity_check;
alter table public.zoho_queue add constraint zoho_queue_entity_check check (entity in ('lead', 'contact', 'deal', 'invoice', 'booking'));

-- admin: a booking made on the website counter, by phone, or in another app
create or replace function public.admin_create_booking_ext(
  p_source text, p_external_ref text, p_amount numeric,
  p_sport text, p_game text, p_date date, p_start time, p_slots int, p_name text, p_phone text, p_email text,
  p_players int, p_requests text, p_mark_paid boolean, p_size text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb; v_src text := lower(coalesce(nullif(trim(p_source), ''), 'walk-in'));
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if v_src not in ('walk-in', 'playo', 'district', 'turftown', 'hudle', 'other') then raise exception 'INVALID_INPUT'; end if;
  if p_amount is not null and (p_amount < 0 or p_amount > 100000) then raise exception 'INVALID_INPUT'; end if;
  if v_src <> 'walk-in' and p_external_ref is not null and exists (select 1 from public.bookings where source = v_src and external_ref = left(trim(p_external_ref), 60) and status in ('pending', 'confirmed')) then
    raise exception 'DUPLICATE_EXTERNAL';
  end if;
  j := public.admin_create_booking_game(p_sport, p_game, p_date, p_start, p_slots, p_name, p_phone, p_email, p_players, p_requests, p_mark_paid, p_size);
  update public.bookings set source = v_src, external_ref = nullif(left(trim(coalesce(p_external_ref, '')), 60), ''),
         amount = coalesce(p_amount, amount),
         amount_paid = case when payment_status = 'paid' then coalesce(p_amount, amount) else amount_paid end
   where id = (j->>'id')::uuid;
  return public._booking_json((j->>'id')::uuid) || jsonb_build_object('source', v_src);
end $$;
revoke all on function public.admin_create_booking_ext(text, text, numeric, text, text, date, time, int, text, text, text, int, text, boolean, text) from public, anon;
grant execute on function public.admin_create_booking_ext(text, text, numeric, text, text, date, time, int, text, text, text, int, text, boolean, text) to authenticated;

create or replace function public.admin_list_bookings(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return coalesce((select jsonb_agg(public._booking_json(b.id) || jsonb_build_object('created_by', b.created_by,
            'has_account', c.user_id is not null, 'source', b.source, 'external_ref', b.external_ref) order by b.start_ts desc)
     from public.bookings b join public.customers c on c.id = b.customer_id
    where (p_from is null or b.start_ts >= p_from::timestamp) and (p_to is null or b.start_ts < (p_to + 1)::timestamp)), '[]'::jsonb);
end $$;

-- ---------- Zoho: booking customer -> Contacts, booking -> Deals ----------
create or replace function public._zoho_sync_booking(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare b record; con text; src text; zid text := (select zoho_id from public.zoho_links where entity = 'booking' and local_key = p_id::text);
begin
  select bk.*, cu.name as cname, cu.phone as cphone, cu.email as cemail, ct.name as court
    into b from public.bookings bk join public.customers cu on cu.id = bk.customer_id join public.courts ct on ct.id = bk.court_id where bk.id = p_id;
  if not found then return null; end if;
  if b.status not in ('confirmed', 'cancelled') or (b.status = 'cancelled' and zid is null and b.paid_at is null) then return null; end if;
  src := case b.source when 'playo' then 'Playo' when 'district' then 'District' when 'turftown' then 'TurfTown' when 'hudle' then 'Hudle'
                       when 'walk-in' then 'Walk-in / phone' when 'other' then 'Other app' else 'Website' end;
  con := public._zoho_save('customer', b.customer_id::text, 'Contacts', public._jclean(jsonb_build_object(
    'Last_Name', left(b.cname, 80), 'Phone', b.cphone, 'Mobile', b.cphone, 'Email', b.cemail,
    'Description', 'Turf / court customer at Marina FC.')));
  return public._zoho_save('booking', p_id::text, 'Deals', public._jclean(jsonb_build_object(
    'Deal_Name', left(initcap(coalesce(b.game, b.sport)) || ' booking ' || b.ref || ' – ' || to_char(b.start_ts, 'DD Mon HH12:MI AM') || ' (' || src || ')', 120),
    'Stage', case when b.status = 'cancelled' then 'Closed Lost' else 'Closed Won' end,
    'Closing_Date', to_char(b.start_ts, 'YYYY-MM-DD'),
    'Amount', b.amount,
    'Type', 'New Business',
    'Contact_Name', jsonb_build_object('id', con),
    'Description', concat_ws(E'\n',
      'Booking: ' || b.ref, 'Booked via: ' || src, 'App booking ID: ' || b.external_ref,
      'Game: ' || initcap(coalesce(b.game, b.sport)) || coalesce(' · ' || b.size, '') || ' · ' || b.court,
      'When: ' || to_char(b.start_ts, 'Dy DD Mon YYYY, HH12:MI AM') || ' to ' || to_char(b.end_ts, 'HH12:MI AM'),
      'Amount: Rs ' || b.amount || ' · Paid: Rs ' || coalesce(b.amount_paid, 0) || ' · Payment: ' || b.payment_status,
      'Status: ' || b.status || coalesce(' (' || b.cancel_reason || ')', ''),
      'Players: ' || b.players, 'Notes: ' || b.special_requests))));
end $$;
revoke all on function public._zoho_sync_booking(uuid) from public, anon, authenticated;

drop trigger if exists trg_zoho on public.bookings;
create trigger trg_zoho after insert or update on public.bookings for each row execute function public._zoho_trg();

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
    elsif tg_table_name = 'bookings' then
      if n->>'status' in ('confirmed', 'cancelled') or exists (select 1 from public.zoho_links where entity = 'booking' and local_key = n->>'id') then
        perform public._zoho_enqueue('booking', n->>'id');
      end if;
    elsif tg_table_name = 'fee_invoices' then
      if o is null or (n - 'zoho_invoice_no') <> (o - 'zoho_invoice_no') then
        perform public._zoho_enqueue('deal', n->>'student_id');
        if (select books_org_id from public.zoho_config where id = 1) is not null then
          perform public._zoho_enqueue('invoice', n->>'id');
        end if;
      end if;
    end if;
  exception when others then raise warning 'zoho enqueue skipped: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function public.zoho_sync(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; done int := 0; failed int := 0;
begin
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then return jsonb_build_object('sent', 0, 'failed', 0); end if;
  if not pg_try_advisory_xact_lock(hashtext('mfc-zoho-sync')) then return jsonb_build_object('sent', 0, 'failed', 0, 'busy', true); end if;
  for q in select * from public.zoho_queue where attempts < 5
           order by case entity when 'contact' then 1 when 'deal' then 2 when 'invoice' then 3 when 'booking' then 4 else 5 end, queued_at limit greatest(1, least(p_limit, 200)) loop
    begin
      case q.entity
        when 'lead'    then perform public._zoho_sync_lead(q.local_key::uuid);
        when 'contact' then perform public._zoho_sync_contact(q.local_key);
        when 'deal'    then perform public._zoho_sync_deal(q.local_key::uuid);
        when 'invoice' then perform public._books_sync_invoice(q.local_key::uuid);
        when 'booking' then perform public._zoho_sync_booking(q.local_key::uuid);
      end case;
      delete from public.zoho_queue where entity = q.entity and local_key = q.local_key and queued_at = q.queued_at;
      done := done + 1;
    exception when others then
      update public.zoho_queue set attempts = attempts + 1, last_error = left(sqlerrm, 300) where entity = q.entity and local_key = q.local_key;
      update public.zoho_config set last_error = left(sqlerrm, 300) where id = 1;
      failed := failed + 1;
      exit when sqlerrm like 'ZOHO_AUTH%' or sqlerrm like 'ZOHO_NOT_CONNECTED%';
    end;
  end loop;
  update public.zoho_config set last_sync_at = now(), last_error = case when failed = 0 then null else last_error end where id = 1;
  return jsonb_build_object('sent', done, 'failed', failed);
end $$;

create or replace function public.zoho_status() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1);
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object(
    'connected', c.enabled and public._zoho_secret('zoho_refresh_token') is not null,
    'org_id', c.org_id, 'org_name', c.org_name, 'connected_at', c.connected_at,
    'books_org_id', c.books_org_id, 'books_org_name', c.books_org_name,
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
      'deals', (select count(*) from public.zoho_links where entity = 'deal'),
      'bookings', (select count(*) from public.zoho_links where entity = 'booking'),
      'invoices', (select count(*) from public.zoho_links where entity = 'books_invoice'),
      'payments', (select count(*) from public.zoho_links where entity = 'books_payment')));
end $$;

create or replace function public.zoho_copy_all() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  perform public._zoho_enqueue('lead', id::text) from public.leads;
  perform public._zoho_enqueue('contact', email) from (select distinct email from public.student_guardians) g;
  perform public._zoho_enqueue('deal', id::text) from public.students;
  perform public._zoho_enqueue('booking', id::text) from public.bookings where status = 'confirmed' or (status = 'cancelled' and paid_at is not null);
  if (select books_org_id from public.zoho_config where id = 1) is not null then
    perform public._zoho_enqueue('invoice', id::text) from public.fee_invoices where status <> 'cancelled';
  end if;
  return public.zoho_status();
end $$;

revoke all on function public.zoho_sync(int) from public, anon, authenticated;
revoke all on function public.zoho_status() from public, anon;
grant execute on function public.zoho_status() to authenticated;
revoke all on function public.zoho_copy_all() from public, anon;
grant execute on function public.zoho_copy_all() to authenticated;

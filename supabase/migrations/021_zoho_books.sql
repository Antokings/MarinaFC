-- 021: Zoho Books sync for academy fee invoices (Marina FC Books org only). User, 22 Dec 2026.
--   Website fee invoice  -> Books invoice for the parent (customer), no tax, reference = MFC-… number, marked Sent
--   Marked paid          -> Books customer payment against that invoice
--   Cancelled            -> Books invoice voided
--   The Books invoice number is written back to fee_invoices.zoho_invoice_no.
-- Uses the same Zoho connection as 020 (refresh token in Vault). The code must include the Books scopes:
--   ZohoCRM.modules.ALL,ZohoCRM.org.READ,ZohoBooks.contacts.ALL,ZohoBooks.invoices.ALL,ZohoBooks.customerpayments.ALL,ZohoBooks.settings.ALL
-- Books starts only after the owner saves the Books Organization ID in Admin -> Settings -> Zoho.
-- An invoice that already had a Zoho invoice number typed in by hand is left alone (it is already in Books).
-- Run after 020. Safe to run again (if you re-run it, re-run 022 after it).

alter table public.zoho_config add column if not exists books_org_id   text;
alter table public.zoho_config add column if not exists books_org_name text;
alter table public.zoho_config add column if not exists books_item_id  text;

alter table public.zoho_links drop constraint if exists zoho_links_entity_check;
alter table public.zoho_links add constraint zoho_links_entity_check
  check (entity in ('lead', 'account', 'contact', 'deal', 'customer', 'booking', 'books_contact', 'books_invoice', 'books_payment', 'books_void', 'books_refund'));
alter table public.zoho_queue drop constraint if exists zoho_queue_entity_check;
alter table public.zoho_queue add constraint zoho_queue_entity_check check (entity in ('lead', 'contact', 'deal', 'invoice', 'booking'));

-- one Books API call. Raises ZOHO_BOOKS on any failure; returns the JSON body.
create or replace function public._books_call(p_method text, p_path text, p_body jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare c public.zoho_config := (select z from public.zoho_config z where id = 1); tok text; r record; j jsonb;
begin
  if c.books_org_id is null then raise exception 'ZOHO_BOOKS_OFF'; end if;
  tok := public._zoho_token();
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000'); exception when others then null; end;
  select * into r from extensions.http((p_method,
      c.api_url || '/books/v3' || p_path || case when p_path like '%?%' then '&' else '?' end || 'organization_id=' || c.books_org_id,
      array[extensions.http_header('Authorization', 'Zoho-oauthtoken ' || tok)],
      'application/json', coalesce(p_body::text, ''))::extensions.http_request);
  if r.status = 401 then update public.zoho_config set access_token = null where id = 1; end if;
  begin j := nullif(r.content, '')::jsonb; exception when others then j := jsonb_build_object('message', left(coalesce(r.content, ''), 200)); end;
  if r.status not between 200 and 299 or coalesce((j->>'code')::int, 0) <> 0 then
    raise exception 'ZOHO_BOOKS % %: %', r.status, coalesce(j->>'code', ''), left(coalesce(j->>'message', ''), 200);
  end if;
  return coalesce(j, '{}');
end $$;
revoke all on function public._books_call(text, text, jsonb) from public, anon, authenticated;

-- the service item used on every fee line ("Academy monthly fee"), found or made once
create or replace function public._books_item() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare iid text := (select books_item_id from public.zoho_config where id = 1); j jsonb;
begin
  if iid is not null then return iid; end if;
  j := public._books_call('GET', '/items?name=' || 'Academy%20monthly%20fee');
  iid := j #>> '{items,0,item_id}';
  if iid is null then
    j := public._books_call('POST', '/items', jsonb_build_object('name', 'Academy monthly fee', 'rate', 0, 'product_type', 'service',
           'description', 'Marina FC football academy monthly coaching fee'));
    iid := j #>> '{item,item_id}';
  end if;
  update public.zoho_config set books_item_id = iid where id = 1;
  return iid;
end $$;
revoke all on function public._books_item() from public, anon, authenticated;

-- the parent as a Books customer (matched by email first, so nothing is duplicated)
create or replace function public._books_customer(p_email text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare cid text := (select zoho_id from public.zoho_links where entity = 'books_contact' and local_key = lower(p_email));
        g record; j jsonb; nm text;
begin
  if cid is not null then return cid; end if;
  select max(sg.name) filter (where coalesce(trim(sg.name), '') <> '') as name, max(sg.phone) as phone
    into g from public.student_guardians sg where sg.email = lower(p_email);
  nm := coalesce(g.name, split_part(p_email, '@', 1));
  j := public._books_call('GET', '/contacts?contact_type=customer&email=' || replace(replace(lower(p_email), '+', '%2B'), '@', '%40'));
  cid := j #>> '{contacts,0,contact_id}';
  if cid is null then
    j := public._books_call('POST', '/contacts', public._jclean(jsonb_build_object(
      'contact_name', left(nm, 100), 'contact_type', 'customer', 'customer_sub_type', 'individual',
      'contact_persons', jsonb_build_array(public._jclean(jsonb_build_object('first_name', left(nm, 100), 'email', lower(p_email),
                                                                              'mobile', g.phone, 'is_primary_contact', true))),
      'notes', 'Parent at Marina FC academy (from the website)')));
    cid := j #>> '{contact,contact_id}';
  end if;
  insert into public.zoho_links (entity, local_key, zoho_id) values ('books_contact', lower(p_email), cid)
    on conflict (entity, local_key) do update set zoho_id = excluded.zoho_id, synced_at = now();
  return cid;
end $$;
revoke all on function public._books_customer(text) from public, anon, authenticated;

-- one website invoice -> Books (create / update while unpaid / payment / void)
create or replace function public._books_sync_invoice(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.fee_invoices; s public.students; par text; cust text; bid text; bno text; j jsonb; body jsonb; amt numeric; mode text;
begin
  select * into f from public.fee_invoices where id = p_id;
  if not found then return null; end if;
  select * into s from public.students where id = f.student_id;
  bid := (select zoho_id from public.zoho_links where entity = 'books_invoice' and local_key = p_id::text);

  if bid is null then
    if f.status = 'cancelled' then return null; end if;                    -- never reached Books: nothing to do
    if f.zoho_invoice_no is not null then return null; end if;             -- already put in Books by hand
    select sg.email into par from public.student_guardians sg where sg.student_id = f.student_id order by sg.created_at limit 1;
    if par is null then raise exception 'ZOHO_BOOKS: % has no parent email, so there is no Books customer', s.name; end if;
    cust := public._books_customer(par);
  end if;

  body := jsonb_build_object(
    'reference_number', f.number,
    'date', to_char(f.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
    'due_date', to_char(greatest(coalesce(f.due_date, (f.created_at at time zone 'Asia/Kolkata')::date), (f.created_at at time zone 'Asia/Kolkata')::date), 'YYYY-MM-DD'),  -- Books refuses a due date before the invoice date
    'line_items', jsonb_build_array(jsonb_build_object(
        'item_id', public._books_item(), 'name', 'Academy monthly fee',
        'description', f.description || ' – ' || s.name || ' (' || to_char(f.period_month, 'Mon YYYY') || ')',
        'rate', f.amount, 'quantity', 1)),
    'notes', 'Student: ' || s.name || '. Website invoice ' || f.number || '.',
    'terms', 'No GST: Marina FC is not registered under GST.');

  if bid is null then
    j := public._books_call('POST', '/invoices', body || jsonb_build_object('customer_id', cust));
    bid := j #>> '{invoice,invoice_id}'; bno := j #>> '{invoice,invoice_number}';
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_invoice', p_id::text, bid)
      on conflict (entity, local_key) do update set zoho_id = excluded.zoho_id, synced_at = now();
    perform public._books_call('POST', '/invoices/' || bid || '/status/sent');
    update public.fee_invoices set zoho_invoice_no = bno where id = p_id and zoho_invoice_no is distinct from bno;
  elsif f.status = 'unpaid' and not exists (select 1 from public.zoho_links where entity in ('books_payment', 'books_void') and local_key = p_id::text) then
    perform public._books_call('PUT', '/invoices/' || bid, body);           -- amount or text changed before payment
  end if;

  if f.status = 'paid' and not exists (select 1 from public.zoho_links where entity = 'books_payment' and local_key = p_id::text) then
    cust := coalesce(cust, (select l.zoho_id from public.student_guardians sg join public.zoho_links l on l.entity = 'books_contact' and l.local_key = sg.email
                             where sg.student_id = f.student_id order by sg.created_at limit 1));
    if cust is null then
      j := public._books_call('GET', '/invoices/' || bid);
      cust := j #>> '{invoice,customer_id}';
    end if;
    amt := f.total;
    mode := case f.paid_via when 'cash' then 'cash' when 'card' then 'creditcard' else 'banktransfer' end;
    j := public._books_call('POST', '/customerpayments', public._jclean(jsonb_build_object(
      'customer_id', cust, 'payment_mode', mode, 'amount', amt,
      'date', to_char(coalesce(f.paid_at, now()) at time zone 'Asia/Kolkata', 'YYYY-MM-DD'),
      'reference_number', left(coalesce(f.payment_ref, f.number), 50),
      'description', 'Paid via ' || coalesce(f.paid_via, 'website') || ' for ' || f.number,
      'invoices', jsonb_build_array(jsonb_build_object('invoice_id', bid, 'amount_applied', amt)))));
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_payment', p_id::text, coalesce(j #>> '{payment,payment_id}', 'done'))
      on conflict (entity, local_key) do nothing;
  end if;

  if f.status = 'cancelled' and not exists (select 1 from public.zoho_links where entity = 'books_void' and local_key = p_id::text) then
    perform public._books_call('POST', '/invoices/' || bid || '/status/void');
    insert into public.zoho_links (entity, local_key, zoho_id) values ('books_void', p_id::text, bid) on conflict (entity, local_key) do nothing;
  end if;
  return bid;
end $$;
revoke all on function public._books_sync_invoice(uuid) from public, anon, authenticated;

-- invoices also go to the queue (only while Books is set up); the Books number written back doesn't re-queue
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
           order by case entity when 'contact' then 1 when 'deal' then 2 when 'invoice' then 3 else 4 end, queued_at limit greatest(1, least(p_limit, 200)) loop
    begin
      case q.entity
        when 'lead'    then perform public._zoho_sync_lead(q.local_key::uuid);
        when 'contact' then perform public._zoho_sync_contact(q.local_key);
        when 'deal'    then perform public._zoho_sync_deal(q.local_key::uuid);
        when 'invoice' then perform public._books_sync_invoice(q.local_key::uuid);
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
revoke all on function public.zoho_sync(int) from public, anon, authenticated;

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
      'invoices', (select count(*) from public.zoho_links where entity = 'books_invoice'),
      'payments', (select count(*) from public.zoho_links where entity = 'books_payment')));
end $$;
revoke all on function public.zoho_status() from public, anon;
grant execute on function public.zoho_status() to authenticated;

-- owner: switch Books on for one Books organization (checked against what the Zoho login can open)
create or replace function public.zoho_set_books_org(p_org_id text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare j jsonb; o jsonb; v_id text := trim(coalesce(p_org_id, ''));
begin
  if not public.is_owner() then raise exception 'NOT_ALLOWED'; end if;
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  if v_id = '' then
    update public.zoho_config set books_org_id = null, books_org_name = null, books_item_id = null where id = 1;
    delete from public.zoho_queue where entity = 'invoice';
    return public.zoho_status();
  end if;
  if v_id !~ '^[0-9]{5,20}$' then raise exception 'ZOHO_INPUT'; end if;
  update public.zoho_config set books_org_id = v_id where id = 1;   -- needed for the call below
  begin
    j := public._books_call('GET', '/organizations');
  exception when others then
    update public.zoho_config set books_org_id = null where id = 1;
    raise exception 'ZOHO_BOOKS_SCOPE: %', sqlerrm;
  end;
  select x into o from jsonb_array_elements(coalesce(j->'organizations', '[]')) x where x->>'organization_id' = v_id;
  if o is null then
    update public.zoho_config set books_org_id = null where id = 1;
    raise exception 'ZOHO_BOOKS_ORG: %', coalesce((select string_agg(x->>'name' || ' (' || (x->>'organization_id') || ')', ', ')
                                                   from jsonb_array_elements(coalesce(j->'organizations', '[]')) x), 'none');
  end if;
  update public.zoho_config set books_org_name = o->>'name', books_item_id = null where id = 1;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_set_books_org(text) from public, anon;
grant execute on function public.zoho_set_books_org(text) to authenticated;

create or replace function public.zoho_copy_all() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'NOT_ALLOWED'; end if;
  if not coalesce((select enabled from public.zoho_config where id = 1), false) then raise exception 'ZOHO_NOT_CONNECTED'; end if;
  perform public._zoho_enqueue('lead', id::text) from public.leads;
  perform public._zoho_enqueue('contact', email) from (select distinct email from public.student_guardians) g;
  perform public._zoho_enqueue('deal', id::text) from public.students;
  if (select books_org_id from public.zoho_config where id = 1) is not null then
    perform public._zoho_enqueue('invoice', id::text) from public.fee_invoices where status <> 'cancelled';
  end if;
  return public.zoho_status();
end $$;
revoke all on function public.zoho_copy_all() from public, anon;
grant execute on function public.zoho_copy_all() to authenticated;

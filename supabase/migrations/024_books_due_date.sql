-- 024: Books refused invoices raised after their due date ("Due date should be after invoice date",
-- e.g. a December invoice made on 22 Dec with due date 10 Dec). The Books due date is now never
-- earlier than the invoice date. Safe to re-run. Failed invoices are retried straight away.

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

update public.zoho_queue set attempts = 0, last_error = null where entity = 'invoice' and attempts > 0;

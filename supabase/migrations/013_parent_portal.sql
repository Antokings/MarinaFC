-- 013: parent portal (22 Dec 2026)
--   * parents pay their child's monthly fee invoice online (DEMO checkout until Razorpay is connected: nothing is charged)
--   * a quick "am I a parent?" check for the portal
-- Run after 012. Safe to run again.

-- is the signed-in person a parent of at least one child? (used to decide what the portal shows)
create or replace function public.parent_status() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'email', public._my_email(),
    'children', (select count(*) from public.student_guardians g join public.students s on s.id = g.student_id
                  where g.email = public._my_email() and s.status <> 'left'),
    'name', (select g.name from public.student_guardians g where g.email = public._my_email() and g.name is not null limit 1))
$$;

-- parent pays a fee invoice (demo mode only; Razorpay replaces this in step 6)
create or replace function public.parent_demo_pay_invoice(p_id uuid, p_method text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare f public.fee_invoices; mode text;
begin
  if auth.uid() is null then raise exception 'LOGIN_REQUIRED'; end if;
  select pc.mode into mode from public.payment_config pc where pc.id = 1;
  if mode is distinct from 'demo' then raise exception 'PAYMENT_MODE'; end if;
  if p_method not in ('upi', 'card', 'netbanking') then raise exception 'INVALID_INPUT'; end if;
  select * into f from public.fee_invoices where id = p_id for update;
  if not found or not public.is_guardian_of(f.student_id) then raise exception 'NOT_FOUND'; end if;
  if f.status = 'paid' then return to_jsonb(f); end if;          -- double tap
  if f.status <> 'unpaid' then raise exception 'INVALID_STATE'; end if;
  update public.fee_invoices set status = 'paid', paid_at = now(), paid_via = 'online',
         payment_ref = 'DEMO-' || upper(p_method) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
   where id = p_id returning * into f;
  perform public._audit('fees.paid_online_demo', 'fee_invoices', f.number, jsonb_build_object('method', p_method, 'amount', f.total));
  return to_jsonb(f);
end $$;

revoke all on function public.parent_status(), public.parent_demo_pay_invoice(uuid, text) from public, anon;
grant execute on function public.parent_status(), public.parent_demo_pay_invoice(uuid, text) to authenticated;

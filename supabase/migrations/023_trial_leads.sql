-- 023: free-trial requests stand out in Zoho Leads (user, 22 Dec 2026).
--   The "free trial" form (Academy -> register, all "Book a free trial" buttons) and enquiries with the subject
--   "Free trial session" already reach Zoho Leads; now their Company reads "Free trial request" and the
--   description starts with FREE TRIAL REQUESTED, so they can be filtered. Re-sends existing ones once.
-- Run after 022. Safe to run again.

create or replace function public._zoho_sync_lead(p_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare l public.leads; nm text;
begin
  select * into l from public.leads where id = p_id;
  if not found then return null; end if;
  nm := coalesce(l.parent_name, l.name);
  return public._zoho_save('lead', p_id::text, 'Leads', public._jclean(jsonb_build_object(
    'Last_Name', left(nm, 80),
    'Company', case when l.kind = 'job' then 'Coach application'
                    when l.wants_trial or coalesce(l.subject, '') ilike '%trial%' then 'Free trial request'
                    when l.kind = 'registration' then 'Academy registration' else 'Website enquiry' end,
    'Designation', case l.kind when 'job' then left(l.role, 100) end,
    'Email', l.email, 'Phone', l.phone, 'Mobile', coalesce(l.whatsapp, l.phone),
    'Lead_Status', case l.status when 'new' then 'Not Contacted' when 'contacted' then 'Contacted'
                                 when 'trial' then 'Contact in Future' when 'joined' then 'Pre-Qualified' else 'Lost Lead' end,
    'Description', concat_ws(E'\n',
      case when l.wants_trial or coalesce(l.subject, '') ilike '%trial%' then 'FREE TRIAL REQUESTED' end,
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

-- update the trial leads already in Zoho
select public._zoho_enqueue('lead', id::text) from public.leads where wants_trial or coalesce(subject, '') ilike '%trial%';

-- 031: branded HTML emails sent by the site (Resend) when an enquiry, academy registration or coach application comes in.
--   * the club gets the details (Reply-To = the person, so "Reply" goes to them), the person gets a thank-you with their reference
--   * emails are queued in email_outbox and sent once a minute by pg_cron (email_flush), like the slot sync in 026
--   * the Resend API key is kept only in Supabase Vault (name: resend_api_key). Sending stays OFF until the owner saves a sender
--     address and a key in Admin > Settings > Emails and turns it on.
-- Run after 030. Safe to run again.

create table if not exists public.email_config (
  id            int primary key default 1 check (id = 1),
  enabled       boolean not null default false,
  from_address  text,
  notify_to     text not null default 'support@marinafootballclub.com',
  logo_url      text not null default 'https://antokings.github.io/MarinaFC/icons/icon-192.png',
  whatsapp_url  text not null default 'https://wa.me/919176127400',
  club_phone    text not null default '+91 91761 27400',
  club_address  text not null default 'Azhwancherry, Mugalivakkam, Chennai, Tamil Nadu',
  last_error    text,
  last_sent_at  timestamptz
);
insert into public.email_config (id) values (1) on conflict do nothing;
alter table public.email_config enable row level security;
revoke all on public.email_config from anon, authenticated;
grant all on public.email_config to service_role;

create table if not exists public.email_outbox (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  to_address text not null,
  reply_to   text,
  subject    text not null,
  html       text not null,
  text_body  text not null,
  ref        text,
  status     text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts   int not null default 0,
  last_error text,
  sent_at    timestamptz
);
create index if not exists email_outbox_todo_idx on public.email_outbox (status, id);
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;
grant all on public.email_outbox to service_role;

create or replace function public._email_key() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare s text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 order by created_at desc limit 1' into s using 'resend_api_key';
  return s;
end $$;
revoke all on function public._email_key() from public, anon, authenticated;

create or replace function public._email_esc(t text) returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- ["Label", "value", ...] -> [["Label","value"], ...] without the empty values
create or replace function public._email_rows(v text[]) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_array(v[i], v[i + 1]) order by i), '[]'::jsonb)
    from generate_series(1, coalesce(array_length(v, 1), 0), 2) i
   where nullif(trim(coalesce(v[i + 1], '')), '') is not null
$$;

create or replace function public._email_wa(p_phone text) returns text language sql immutable as $$
  select 'https://wa.me/' || case when length(d) = 10 then '91' || d when length(d) = 11 and left(d, 1) = '0' then '91' || right(d, 10) else d end
    from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) x
$$;

-- the one email layout: dark header with the logo, lime rule, sections of "label: value" rows, optional button, footer
-- p_sections: [{"title": "...", "rows": [["k","v"], ...]}  or  {"title": "...", "text": "..."}]
create or replace function public._email_build(p_heading text, p_intro text, p_sections jsonb, p_cta_label text, p_cta_url text, p_footer text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $f$
declare c public.email_config; h text; t text; sec jsonb; r jsonb;
begin
  select * into c from public.email_config where id = 1;
  t := p_heading || E'\n\n' || coalesce(p_intro, '') || E'\n';
  h := '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
    || '<body style="margin:0;padding:0;background:#e9f0ee"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9f0ee"><tr><td align="center" style="padding:24px 12px">'
    || '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif">'
    || '<tr><td style="background:#0c1210;padding:20px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>'
    || '<td><img src="' || public._email_esc(c.logo_url) || '" width="52" height="52" alt="Marina FC" style="display:block;border-radius:8px"></td>'
    || '<td style="padding-left:14px"><div style="color:#ffffff;font-size:22px;font-weight:800;letter-spacing:1px">MARINA <span style="color:#b6f23a">FC</span></div>'
    || '<div style="color:#9fb0a8;font-size:11px;letter-spacing:3px">PLAY. TRAIN. COMPETE.</div></td></tr></table></td></tr>'
    || '<tr><td style="height:4px;background:#b6f23a;font-size:0;line-height:0">&nbsp;</td></tr>'
    || '<tr><td style="padding:28px 28px 8px;color:#14201c">'
    || '<div style="font-size:21px;font-weight:700">' || public._email_esc(p_heading) || '</div>'
    || '<div style="margin-top:8px;color:#4a5a54;font-size:14px;line-height:1.55">' || public._email_esc(p_intro) || '</div>';
  for sec in select value from jsonb_array_elements(coalesce(p_sections, '[]'::jsonb)) loop
    if sec ? 'text' and nullif(trim(coalesce(sec->>'text', '')), '') is null then continue; end if;
    if sec ? 'rows' and jsonb_array_length(sec->'rows') = 0 then continue; end if;
    h := h || '<div style="margin-top:22px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#4d8a00;font-weight:700;border-bottom:2px solid #b6f23a;padding-bottom:6px">' || public._email_esc(sec->>'title') || '</div>';
    t := t || E'\n' || upper(sec->>'title') || E'\n';
    if sec ? 'text' then
      h := h || '<div style="padding-top:10px;color:#14201c;font-size:14px;line-height:1.6">' || replace(public._email_esc(sec->>'text'), E'\n', '<br>') || '</div>';
      t := t || (sec->>'text') || E'\n';
    else
      h := h || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px">';
      for r in select value from jsonb_array_elements(sec->'rows') loop
        h := h || '<tr><td valign="top" width="36%" style="padding:7px 8px 7px 0;color:#6b7a74;font-size:14px">' || public._email_esc(r->>0)
              || '</td><td style="padding:7px 0;color:#14201c;font-size:14px;font-weight:bold">' || public._email_esc(r->>1) || '</td></tr>';
        t := t || (r->>0) || ': ' || (r->>1) || E'\n';
      end loop;
      h := h || '</table>';
    end if;
  end loop;
  if p_cta_label is not null and p_cta_url is not null then
    h := h || '<div style="margin:26px 0 18px"><a href="' || public._email_esc(p_cta_url) || '" style="display:inline-block;background:#b6f23a;color:#0c1210;font-weight:bold;letter-spacing:1px;font-size:13px;text-decoration:none;padding:12px 22px;border-radius:4px">'
          || upper(public._email_esc(p_cta_label)) || '</a></div>';
    t := t || E'\n' || p_cta_label || ': ' || p_cta_url || E'\n';
  end if;
  h := h || '</td></tr><tr><td style="background:#f3f7f5;padding:16px 28px;color:#6b7a74;font-size:12px;line-height:1.6">'
    || public._email_esc(coalesce(p_footer, '')) || case when p_footer is not null then '<br>' else '' end
    || 'Marina FC &middot; ' || public._email_esc(c.club_address) || ' &middot; ' || public._email_esc(c.club_phone)
    || '</td></tr></table></td></tr></table></body></html>';
  t := t || E'\n' || coalesce(p_footer || E'\n', '') || 'Marina FC, ' || c.club_address || ', ' || c.club_phone;
  return jsonb_build_object('html', h, 'text', t);
end $f$;
revoke all on function public._email_build(text, text, jsonb, text, text, text) from public, anon, authenticated;

create or replace function public._email_enqueue(p_to text, p_subject text, p_mail jsonb, p_ref text, p_reply_to text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.email_outbox (to_address, reply_to, subject, html, text_body, ref)
  values (p_to, nullif(trim(coalesce(p_reply_to, '')), ''), left(p_subject, 200), p_mail->>'html', p_mail->>'text', p_ref);
end $$;
revoke all on function public._email_enqueue(text, text, jsonb, text, text) from public, anon, authenticated;

-- a new enquiry / registration / coach application -> an email to the club and a thank-you to the sender
create or replace function public._email_trg_lead() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.email_config; d jsonb := coalesce(new.details, '{}'); secs jsonb; subj text; head text; intro text; thing text; first text; mine jsonb;
begin
  begin
    select * into c from public.email_config where id = 1;
    if not coalesce(c.enabled, false) then return new; end if;
    first := coalesce(nullif(split_part(trim(coalesce(new.parent_name, new.name)), ' ', 1), ''), 'there');
    if new.kind = 'registration' then
      thing := case when new.wants_trial then 'free trial request' else 'academy registration' end;
      subj := initcap(thing) || ': ' || new.name || coalesce(' (' || new.program || ')', '');
      head := 'New ' || thing;
      intro := coalesce(new.parent_name, 'A parent') || ' would like to register ' || new.name || ' at the Marina FC academy' || case when new.wants_trial then ' and book a free trial session' else '' end || '.';
      secs := jsonb_build_array(
        jsonb_build_object('title', 'Player', 'rows', public._email_rows(array['Name', new.name, 'Date of birth', to_char(new.dob, 'FMDD FMMonth YYYY'), 'Gender', new.gender, 'Experience', d->>'experience'])),
        jsonb_build_object('title', 'Programme', 'rows', public._email_rows(array['Programme', new.program, 'Preferred batch', d->>'batch', 'Preferred slot', d->>'slot'])),
        jsonb_build_object('title', 'Parent / guardian', 'rows', public._email_rows(array['Name', new.parent_name, 'Phone', new.phone, 'WhatsApp', new.whatsapp, 'Email', new.email, 'Area', d->>'area'])),
        jsonb_build_object('title', 'Other information', 'rows', public._email_rows(array['Medical notes', d->>'medical', 'Heard about us', d->>'heard', 'Notes', new.message])));
      mine := jsonb_build_array(jsonb_build_object('title', 'What you sent', 'rows', public._email_rows(array['Player', new.name, 'Programme', new.program, 'Preferred batch', d->>'batch', 'Preferred slot', d->>'slot'])));
    elsif new.kind = 'enquiry' then
      thing := 'enquiry';
      subj := 'Enquiry: ' || coalesce(new.subject, 'General') || ' (' || new.name || ')';
      head := 'New enquiry';
      intro := new.name || ' sent an enquiry about ' || coalesce(new.subject, 'Marina FC') || '.';
      secs := jsonb_build_array(
        jsonb_build_object('title', 'Message', 'text', new.message),
        jsonb_build_object('title', 'Contact', 'rows', public._email_rows(array['Name', new.name, 'Phone', new.phone, 'Email', new.email, 'Topic', new.subject])));
      mine := jsonb_build_array(jsonb_build_object('title', 'Your message', 'text', new.message));
    else
      thing := 'coach application';
      subj := 'Coach application: ' || new.name || coalesce(' - ' || new.role, '');
      head := 'New coach application';
      intro := new.name || ' applied' || coalesce(' for ' || new.role, '') || '.';
      secs := jsonb_build_array(
        jsonb_build_object('title', 'Applicant', 'rows', public._email_rows(array['Name', new.name, 'Role', new.role, 'Licence', d->>'licence', 'Years of coaching', d->>'experience', 'Area', d->>'area', 'Phone', new.phone, 'Email', new.email])),
        jsonb_build_object('title', 'About', 'text', new.message),
        jsonb_build_object('title', 'CV', 'text', case when new.resume_path is not null then 'A CV was uploaded. Open it in Admin > Enquiries.' end));
      mine := jsonb_build_array(jsonb_build_object('title', 'What you sent', 'rows', public._email_rows(array['Role', new.role, 'Area', d->>'area'])));
    end if;
    perform public._email_enqueue(c.notify_to, subj, public._email_build(head, intro, secs, 'Reply on WhatsApp', public._email_wa(coalesce(new.whatsapp, new.phone)), 'Reference ' || new.ref), new.ref, new.email);
    if new.email is not null then
      perform public._email_enqueue(new.email, 'We received your ' || thing || ' - Marina FC',
        public._email_build('Thank you, ' || first, 'We have received your ' || thing || '. Our team will contact you soon to confirm the next steps.', mine, 'Chat on WhatsApp', c.whatsapp_url, 'Your reference is ' || new.ref), new.ref, c.notify_to);
    end if;
  exception when others then null;     -- an email problem must never stop an enquiry from being saved
  end;
  return new;
end $$;
drop trigger if exists trg_email_lead on public.leads;
create trigger trg_email_lead after insert on public.leads for each row execute function public._email_trg_lead();

-- send what is waiting through Resend
create or replace function public.email_flush(p_limit int default 20) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare cfg public.email_config; k text := public._email_key(); e record; r record; done int := 0; failed int := 0; body jsonb;
begin
  select * into cfg from public.email_config where id = 1;
  if not cfg.enabled then return jsonb_build_object('sent', 0, 'failed', 0); end if;
  if not pg_try_advisory_xact_lock(hashtext('mfc-email-flush')) then return jsonb_build_object('sent', 0, 'failed', 0, 'busy', true); end if;
  for e in select * from public.email_outbox where status = 'pending' or (status = 'failed' and attempts < 5) order by id limit greatest(1, least(p_limit, 50)) loop
    begin
      if k is null or cfg.from_address is null then raise exception 'EMAIL_NOT_SET: save the sender address and the Resend key'; end if;
      body := jsonb_build_object('from', cfg.from_address, 'to', jsonb_build_array(e.to_address), 'subject', e.subject, 'html', e.html, 'text', e.text_body)
              || case when e.reply_to is not null then jsonb_build_object('reply_to', e.reply_to) else '{}'::jsonb end;
      begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000'); exception when others then null; end;
      select * into r from extensions.http((
        'POST', 'https://api.resend.com/emails',
        array[extensions.http_header('Authorization', 'Bearer ' || k)],
        'application/json', body::text)::extensions.http_request);
      if r.status not between 200 and 299 then raise exception 'Resend answered %: %', r.status, left(coalesce(r.content, ''), 200); end if;
      update public.email_outbox set status = 'sent', sent_at = now(), attempts = attempts + 1, last_error = null where id = e.id;
      done := done + 1;
    exception when others then
      update public.email_outbox set status = 'failed', attempts = attempts + 1, last_error = left(sqlerrm, 300) where id = e.id;
      update public.email_config set last_error = left(sqlerrm, 300) where id = 1;
      failed := failed + 1;
    end;
  end loop;
  update public.email_config set last_sent_at = case when done > 0 then now() else last_sent_at end, last_error = case when failed = 0 then null else last_error end where id = 1;
  return jsonb_build_object('sent', done, 'failed', failed);
end $$;
revoke all on function public.email_flush(int) from public, anon, authenticated;

create or replace function public.email_status() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.email_config;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into c from public.email_config where id = 1;
  return jsonb_build_object('enabled', c.enabled, 'from_address', c.from_address, 'notify_to', c.notify_to, 'key_set', public._email_key() is not null,
    'owner', public.is_owner(), 'last_sent_at', c.last_sent_at, 'last_error', c.last_error,
    'pending', (select count(*) from public.email_outbox where status = 'pending'),
    'failed', (select count(*) from public.email_outbox where status = 'failed'),
    'sent', (select count(*) from public.email_outbox where status = 'sent'),
    'recent', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
        select id, created_at, to_address, subject, status, attempts, last_error from public.email_outbox order by id desc limit 10) x), '[]'::jsonb));
end $$;
revoke all on function public.email_status() from public, anon;
grant execute on function public.email_status() to authenticated;

create or replace function public.email_save(p_enabled boolean, p_from text, p_notify_to text, p_key text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare sid uuid; f text := nullif(trim(coalesce(p_from, '')), ''); n text := lower(trim(coalesce(p_notify_to, '')));
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  if f is not null and f !~ '^[^<>@\s][^<>@]*<[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+>$' and f !~ '^[^<>@\s]+@[^<>@\s]+\.[^<>@\s]+$' then
    raise exception 'INVALID_INPUT: the sender must look like Marina FC <no-reply@yourdomain.com>';
  end if;
  if n !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_INPUT: enter the email address that should receive enquiries'; end if;
  if p_key is not null and length(trim(p_key)) > 0 then
    if length(trim(p_key)) < 16 then raise exception 'INVALID_INPUT: the Resend API key looks too short'; end if;
    execute 'select id from vault.secrets where name = $1 order by created_at desc limit 1' into sid using 'resend_api_key';
    if sid is null then perform vault.create_secret(trim(p_key), 'resend_api_key'); else perform vault.update_secret(sid, trim(p_key)); end if;
  end if;
  if p_enabled and (f is null or public._email_key() is null) then raise exception 'INVALID_INPUT: save the sender address and the Resend key before turning emails on'; end if;
  update public.email_config set enabled = p_enabled, from_address = f, notify_to = n where id = 1;
  perform public._audit('email.save', 'email_config', '1', jsonb_build_object('enabled', p_enabled));
  return public.email_status();
end $$;
revoke all on function public.email_save(boolean, text, text, text) from public, anon;
grant execute on function public.email_save(boolean, text, text, text) to authenticated;

-- owner: queue a sample email to the notification address and send it now
create or replace function public.email_send_test() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.email_config;
begin
  if not public.is_owner() then raise exception 'FORBIDDEN'; end if;
  select * into c from public.email_config where id = 1;
  if not c.enabled then raise exception 'INVALID_INPUT: turn emails on first'; end if;
  perform public._email_enqueue(c.notify_to, 'Test email - Marina FC',
    public._email_build('Test email', 'If you can read this, the Marina FC website can send emails.',
      jsonb_build_array(jsonb_build_object('title', 'Sample', 'rows', public._email_rows(array['Sender', c.from_address, 'Sent to', c.notify_to]))),
      'Chat on WhatsApp', c.whatsapp_url, 'Test message'), 'TEST', null);
  perform public.email_flush(20);
  return public.email_status();
end $$;
revoke all on function public.email_send_test() from public, anon;
grant execute on function public.email_send_test() to authenticated;

create or replace function public.email_sync_now() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.email_outbox set attempts = 0 where status = 'failed';
  perform public.email_flush(50);
  return public.email_status();
end $$;
revoke all on function public.email_sync_now() from public, anon;
grant execute on function public.email_sync_now() to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mfc-email-flush';
    perform cron.schedule('mfc-email-flush', '* * * * *', 'select public.email_flush(20);');
  end if;
exception when others then raise notice 'pg_cron schedule skipped: %', sqlerrm;
end $$;

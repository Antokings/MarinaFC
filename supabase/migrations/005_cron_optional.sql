-- OPTIONAL: release expired checkout holds every minute with pg_cron.
-- The system is correct WITHOUT this (every availability / booking call releases expired holds first),
-- but this keeps the admin dashboard tidy. Enable the pg_cron extension in Supabase > Database > Extensions first.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('marina-release-holds', '* * * * *', $c$select public.release_expired_holds()$c$);
  end if;
end $$;

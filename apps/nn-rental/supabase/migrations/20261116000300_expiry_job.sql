-- Expire overdue pending requests every 15 minutes.
-- The app also expires them whenever the site or dashboard loads, so this job is a safety net.
-- Requires the pg_cron extension (Supabase: Database > Extensions > pg_cron). Skipped if unavailable.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'expire-pending-bookings';
    perform cron.schedule('expire-pending-bookings', '*/15 * * * *', 'select public.expire_pending_bookings()');
  else
    raise notice 'pg_cron not available; pending requests will expire when the site or dashboard is used.';
  end if;
end $$;

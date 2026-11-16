-- Security Advisor clean-ups (safe to run more than once).
-- 1. Pin search_path on helper functions ("Function Search Path Mutable" warning).
alter function public.manila_today()                    set search_path = public, pg_temp;
alter function public.rental_days(date, date)           set search_path = public, pg_temp;
alter function public.raise_app_error(text, text)       set search_path = public, pg_temp;
alter function public.touch_updated_at()                set search_path = public, pg_temp;
alter function public.normalize_phone(text)             set search_path = public, pg_temp;
alter function public.new_booking_ref()                 set search_path = public, pg_temp;
alter function public.vehicle_json(public.vehicles)     set search_path = public, pg_temp;

-- 2. Keep btree_gist out of the public schema ("Extension in Public" warning).
--    Supabase provides an "extensions" schema for this; the double-booking rule keeps working.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions')
     and exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
                 where e.extname = 'btree_gist' and n.nspname = 'public') then
    alter extension btree_gist set schema extensions;
  end if;
end $$;

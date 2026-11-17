-- N&N Rentals: complete database setup (all migration files in order).
-- Paste this whole file into Supabase > SQL Editor and click Run. Safe to run again.
-- Generated from supabase/migrations/*.sql; edit those files, not this one.

-- ===== 20261116000100_schema.sql =====
-- N&N Car and Motorcycle Rental Services — core schema
-- Business timezone: Asia/Manila. All "today" checks use manila_today().
--
-- Booking rules
--   * Customers can only create PENDING requests (via submit_booking()).
--   * Only an admin can approve. Approval assigns a vehicle and is protected by
--     a database exclusion constraint, so two approved bookings can never
--     overlap on the same vehicle, even when two admins click at once.
--   * Dates are inclusive: a booking from Nov 20 to Nov 22 blocks the vehicle on
--     Nov 20, 21 and 22. Rental days charged = return_date - pickup_date (min 1).
--   * Pending requests expire 48 hours after submission, or at 12:00 noon
--     (Manila) on the pick-up day if that is sooner, but never less than 3 hours
--     after submission. Expired requests can no longer be approved.

create extension if not exists btree_gist;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.manila_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Manila')::date $$;

create or replace function public.rental_days(p_pickup date, p_return date) returns int
language sql immutable as $$ select greatest(p_return - p_pickup, 1) $$;

create or replace function public.raise_app_error(p_code text, p_message text) returns void
language plpgsql as $$
begin
  raise exception using message = p_message, hint = p_code, errcode = 'P0001';
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

create table if not exists public.site_settings (
  id               int primary key default 1 check (id = 1),
  business_name    text not null,
  tagline          text,
  contact_names    text,
  phone_primary    text,
  phone_secondary  text,
  facebook_url     text,
  location         text,
  map_url          text,
  hero_photo_path  text,
  updated_at       timestamptz not null default now()
);

create table if not exists public.vehicles (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 2 and 80),
  model         text check (model is null or char_length(model) <= 80),
  category      text not null default 'car' check (category in ('car','van','pickup','motorcycle')),
  seats         int  not null check (seats between 1 and 30),
  transmission  text check (transmission is null or transmission in ('automatic','manual')),
  daily_rate    numeric(10,2) check (daily_rate is null or (daily_rate >= 0 and daily_rate <= 1000000)),  -- null = "ask for rate"
  photo_path    text check (photo_path is null or char_length(photo_path) <= 300),
  description   text check (description is null or char_length(description) <= 500),
  is_available  boolean not null default true,   -- owner switch: off = in maintenance / not for rent
  is_listed     boolean not null default true,   -- off = hidden from the website (archived)
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.customers (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  phone       text not null unique,      -- normalized, e.g. 09165065410 or +6591234567
  email       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.bookings (
  id                    uuid primary key default gen_random_uuid(),
  ref                   text not null unique,
  customer_id           uuid not null references public.customers(id) on delete restrict,
  requested_vehicle_id  uuid references public.vehicles(id) on delete set null,
  wants_any             boolean not null default false,
  any_category          text check (any_category is null or any_category in ('car','van','pickup','motorcycle')),
  vehicle_id            uuid references public.vehicles(id) on delete restrict,  -- assigned vehicle
  pickup_date           date not null,
  return_date           date not null,
  pickup_location       text not null,
  message               text,
  status                text not null default 'pending'
                        check (status in ('pending','approved','rejected','cancelled','expired','completed')),
  payment_status        text not null default 'unpaid'
                        check (payment_status in ('unpaid','partial','paid','refunded')),
  amount_paid           numeric(10,2) not null default 0 check (amount_paid >= 0),
  daily_rate            numeric(10,2),        -- rate at time of request / approval
  total_amount          numeric(10,2),
  admin_note            text,
  decision_reason       text,
  expires_at            timestamptz not null,
  decided_at            timestamptz,
  decided_by            uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint bookings_dates_ok check (return_date >= pickup_date),
  constraint bookings_approved_has_vehicle check (status not in ('approved','completed') or vehicle_id is not null),
  constraint bookings_specific_or_any check (wants_any or requested_vehicle_id is not null or status <> 'pending'),
  -- Database-level double-booking protection.
  constraint bookings_no_overlap exclude using gist (
    vehicle_id with =,
    daterange(pickup_date, return_date, '[]') with &&
  ) where (status in ('approved','completed'))
);

create index if not exists bookings_status_idx   on public.bookings(status);
create index if not exists bookings_vehicle_idx  on public.bookings(vehicle_id);
create index if not exists bookings_customer_idx on public.bookings(customer_id);
create index if not exists bookings_created_idx  on public.bookings(created_at desc);

create table if not exists public.booking_events (
  id          bigserial primary key,
  booking_id  uuid not null references public.bookings(id) on delete cascade,
  event       text not null,
  from_status text,
  to_status   text,
  note        text,
  actor       uuid,
  created_at  timestamptz not null default now()
);
create index if not exists booking_events_booking_idx on public.booking_events(booking_id, created_at);

create table if not exists public.notification_log (
  id          bigserial primary key,
  booking_id  uuid not null references public.bookings(id) on delete cascade,
  event       text not null,          -- submitted | approved | rejected | cancelled
  channel     text not null,          -- email | sms
  audience    text not null,          -- admin | customer
  recipient   text,
  status      text not null check (status in ('sent','failed','skipped')),
  detail      text,
  created_at  timestamptz not null default now()
);
create unique index if not exists notification_once
  on public.notification_log(booking_id, event, channel, audience) where status = 'sent';

-- updated_at
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

drop trigger if exists vehicles_touch on public.vehicles;
create trigger vehicles_touch before update on public.vehicles for each row execute function public.touch_updated_at();
drop trigger if exists customers_touch on public.customers;
create trigger customers_touch before update on public.customers for each row execute function public.touch_updated_at();
drop trigger if exists bookings_touch on public.bookings;
create trigger bookings_touch before update on public.bookings for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security: nothing is readable or writable by anonymous visitors
-- directly. The public website only uses the SECURITY DEFINER functions below,
-- which expose safe columns and validate every input.
-- ---------------------------------------------------------------------------
alter table public.admins            enable row level security;
alter table public.site_settings     enable row level security;
alter table public.vehicles          enable row level security;
alter table public.customers         enable row level security;
alter table public.bookings          enable row level security;
alter table public.booking_events    enable row level security;
alter table public.notification_log  enable row level security;

drop policy if exists admins_self on public.admins;
create policy admins_self on public.admins for select to authenticated using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['site_settings','vehicles','customers','bookings','booking_events','notification_log'] loop
    execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_all', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------
create or replace function public.log_booking_event(p_booking uuid, p_event text, p_from text, p_to text, p_note text)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.booking_events(booking_id, event, from_status, to_status, note, actor)
  values (p_booking, p_event, p_from, p_to, nullif(btrim(coalesce(p_note,'')), ''), auth.uid());
$$;

-- Marks overdue pending requests as expired. Safe to call often.
create or replace function public.expire_pending_bookings() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int := 0; r record;
begin
  for r in
    update public.bookings set status = 'expired'
     where status = 'pending' and expires_at <= now()
    returning id
  loop
    insert into public.booking_events(booking_id, event, from_status, to_status, note)
    values (r.id, 'expired', 'pending', 'expired', 'No decision before the request expired');
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.vehicle_is_free(p_vehicle uuid, p_pickup date, p_return date, p_ignore_booking uuid default null)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (
    select 1 from public.bookings b
     where b.vehicle_id = p_vehicle
       and b.status in ('approved','completed')
       and (p_ignore_booking is null or b.id <> p_ignore_booking)
       and daterange(b.pickup_date, b.return_date, '[]') && daterange(p_pickup, p_return, '[]')
  )
$$;

create or replace function public.require_admin() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    perform public.raise_app_error('NOT_AUTHORIZED', 'Please sign in with an admin account.');
  end if;
end $$;

create or replace function public.normalize_phone(p text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p,''), '[^0-9+]', '', 'g');
begin
  if d ~ '^\+639[0-9]{9}$' then return '0' || substr(d, 4); end if;
  if d ~ '^639[0-9]{9}$'   then return '0' || substr(d, 3); end if;
  if d ~ '^9[0-9]{9}$'     then return '0' || d; end if;
  if d ~ '^09[0-9]{9}$'    then return d; end if;
  if d ~ '^\+[0-9]{8,15}$' then return d; end if;
  return null;
end $$;

create or replace function public.new_booking_ref() returns text
language plpgsql volatile as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text; i int;
begin
  loop
    s := '';
    for i in 1..5 loop s := s || substr(alphabet, 1 + floor(random() * 32)::int, 1); end loop;
    s := 'NN-' || to_char(now() at time zone 'Asia/Manila', 'YYMMDD') || '-' || s;
    exit when not exists (select 1 from public.bookings where ref = s);
  end loop;
  return s;
end $$;

create or replace function public.vehicle_json(v public.vehicles) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', v.id, 'name', v.name, 'model', v.model, 'category', v.category, 'seats', v.seats,
    'transmission', v.transmission, 'daily_rate', v.daily_rate, 'photo_path', v.photo_path,
    'description', v.description, 'is_available', v.is_available)
$$;

-- ---------------------------------------------------------------------------
-- PUBLIC functions (website)
-- ---------------------------------------------------------------------------
create or replace function public.get_site() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select to_jsonb(s) - 'id' - 'updated_at' from public.site_settings s where id = 1), '{}'::jsonb)
$$;

-- Fleet with availability for the chosen dates (dates optional).
create or replace function public.get_fleet(p_pickup date default null, p_return date default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_pickup is not null and p_return is not null and p_return < p_pickup then
    perform public.raise_app_error('INVALID_DATES', 'The return date must be on or after the pick-up date.');
  end if;
  return coalesce((
    select jsonb_agg(
             public.vehicle_json(v) || jsonb_build_object(
               'available_for_dates',
               v.is_available and (p_pickup is null or p_return is null
                                   or public.vehicle_is_free(v.id, p_pickup, p_return)))
             order by v.sort_order, v.daily_rate, v.name)
      from public.vehicles v where v.is_listed), '[]'::jsonb);
end $$;

create or replace function public.submit_booking(
  p_full_name text, p_phone text, p_email text, p_vehicle_id uuid, p_any_category text,
  p_pickup date, p_return date, p_location text, p_message text, p_website text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_name text := btrim(coalesce(p_full_name, ''));
  v_phone text := public.normalize_phone(p_phone);
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_loc text := btrim(coalesce(p_location, ''));
  v_msg text := nullif(btrim(coalesce(p_message, '')), '');
  v_cat text := nullif(btrim(coalesce(p_any_category, '')), '');
  v_today date := public.manila_today();
  v_vehicle public.vehicles;
  v_customer uuid;
  v_booking public.bookings;
  v_expires timestamptz;
  v_noon timestamptz;
  v_rate numeric;
begin
  perform public.expire_pending_bookings();

  if coalesce(p_website, '') <> '' then
    perform public.raise_app_error('INVALID_REQUEST', 'Your request could not be sent. Please call us instead.');
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    perform public.raise_app_error('INVALID_NAME', 'Please enter your full name (2 to 80 characters).');
  end if;
  if v_phone is null then
    perform public.raise_app_error('INVALID_PHONE', 'Please enter a valid mobile number, for example 0916 506 5410.');
  end if;
  if v_email is not null and (char_length(v_email) > 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    perform public.raise_app_error('INVALID_EMAIL', 'Please check your email address, or leave it empty.');
  end if;
  if p_pickup is null or p_return is null then
    perform public.raise_app_error('INVALID_DATES', 'Please choose your pick-up and return dates.');
  end if;
  if p_pickup < v_today then
    perform public.raise_app_error('INVALID_DATES', 'The pick-up date cannot be in the past.');
  end if;
  if p_return < p_pickup then
    perform public.raise_app_error('INVALID_DATES', 'The return date must be on or after the pick-up date.');
  end if;
  if p_pickup > v_today + 365 then
    perform public.raise_app_error('INVALID_DATES', 'Bookings can be requested up to one year ahead.');
  end if;
  if p_return - p_pickup > 60 then
    perform public.raise_app_error('INVALID_DATES', 'For rentals longer than 60 days, please call us directly.');
  end if;
  if char_length(v_loc) < 2 or char_length(v_loc) > 160 then
    perform public.raise_app_error('INVALID_LOCATION', 'Please enter where you want to pick up the vehicle.');
  end if;
  if v_msg is not null and char_length(v_msg) > 1000 then
    perform public.raise_app_error('INVALID_MESSAGE', 'Please keep your message under 1000 characters.');
  end if;
  if v_cat is not null and v_cat not in ('car','van','pickup','motorcycle') then
    perform public.raise_app_error('INVALID_VEHICLE', 'Please choose a vehicle.');
  end if;

  -- Abuse limits per phone number.
  if (select count(*) from public.bookings b join public.customers c on c.id = b.customer_id
       where c.phone = v_phone and b.status = 'pending') >= 3 then
    perform public.raise_app_error('TOO_MANY_PENDING',
      'You already have 3 requests waiting for approval. Please wait for our reply or call us.');
  end if;
  if (select count(*) from public.bookings b join public.customers c on c.id = b.customer_id
       where c.phone = v_phone and b.created_at > now() - interval '10 minutes') >= 3 then
    perform public.raise_app_error('TOO_MANY_REQUESTS', 'Too many requests in a short time. Please try again in a few minutes.');
  end if;

  if p_vehicle_id is not null then
    select * into v_vehicle from public.vehicles where id = p_vehicle_id and is_listed;
    if not found then
      perform public.raise_app_error('INVALID_VEHICLE', 'That vehicle is no longer offered. Please choose another one.');
    end if;
    if not v_vehicle.is_available or not public.vehicle_is_free(v_vehicle.id, p_pickup, p_return) then
      perform public.raise_app_error('VEHICLE_UNAVAILABLE',
        v_vehicle.name || ' is already booked or unavailable for those dates. Please choose other dates or another vehicle.');
    end if;
    v_rate := v_vehicle.daily_rate;
  else
    if not exists (
      select 1 from public.vehicles v
       where v.is_listed and v.is_available
         and (v_cat is null or v.category = v_cat)
         and public.vehicle_is_free(v.id, p_pickup, p_return)) then
      perform public.raise_app_error('NO_VEHICLE_AVAILABLE',
        'Sorry, no vehicle is free for those dates. Please try different dates or call us.');
    end if;
  end if;

  insert into public.customers(full_name, phone, email)
  values (v_name, v_phone, v_email)
  on conflict (phone) do update
     set full_name = excluded.full_name,
         email = coalesce(excluded.email, public.customers.email)
  returning id into v_customer;

  v_noon := ((p_pickup + time '12:00') at time zone 'Asia/Manila');
  v_expires := greatest(least(now() + interval '48 hours', v_noon), now() + interval '3 hours');

  insert into public.bookings(ref, customer_id, requested_vehicle_id, wants_any, any_category, vehicle_id,
                              pickup_date, return_date, pickup_location, message, daily_rate, total_amount, expires_at)
  values (public.new_booking_ref(), v_customer, p_vehicle_id, p_vehicle_id is null, case when p_vehicle_id is null then v_cat end,
          p_vehicle_id, p_pickup, p_return, v_loc, v_msg, v_rate,
          case when v_rate is null then null else v_rate * public.rental_days(p_pickup, p_return) end, v_expires)
  returning * into v_booking;

  perform public.log_booking_event(v_booking.id, 'submitted', null, 'pending', null);

  return jsonb_build_object(
    'id', v_booking.id, 'ref', v_booking.ref, 'status', v_booking.status,
    'expires_at', v_booking.expires_at, 'days', public.rental_days(p_pickup, p_return),
    'estimated_total', v_booking.total_amount,
    'vehicle', case when v_vehicle.id is null then null else v_vehicle.name end);
end $$;

-- Customers check their own request with the reference number + phone number.
create or replace function public.check_booking(p_ref text, p_phone text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare r record;
begin
  perform public.expire_pending_bookings();
  select b.ref, b.status, b.pickup_date, b.return_date, b.pickup_location, b.total_amount, b.payment_status,
         b.decision_reason, b.expires_at, v.name as vehicle, b.wants_any, b.any_category
    into r
    from public.bookings b join public.customers c on c.id = b.customer_id
    left join public.vehicles v on v.id = b.vehicle_id
   where b.ref = upper(btrim(coalesce(p_ref,''))) and c.phone = public.normalize_phone(p_phone);
  if not found then
    perform public.raise_app_error('NOT_FOUND', 'No booking matches that reference number and phone number.');
  end if;
  return to_jsonb(r);
end $$;

-- ---------------------------------------------------------------------------
-- ADMIN functions (require a signed-in user listed in public.admins)
-- ---------------------------------------------------------------------------
create or replace function public.admin_whoami() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('is_admin', public.is_admin(), 'user_id', auth.uid())
$$;

create or replace function public.admin_booking_json(b public.bookings) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select to_jsonb(b)
    || jsonb_build_object(
      'days', public.rental_days(b.pickup_date, b.return_date),
      'customer', (select jsonb_build_object('id', c.id, 'full_name', c.full_name, 'phone', c.phone, 'email', c.email)
                     from public.customers c where c.id = b.customer_id),
      'vehicle', (select public.vehicle_json(v) from public.vehicles v where v.id = b.vehicle_id),
      'requested_vehicle', (select public.vehicle_json(v) from public.vehicles v where v.id = b.requested_vehicle_id),
      'has_conflict', b.status = 'pending' and b.vehicle_id is not null
                      and not public.vehicle_is_free(b.vehicle_id, b.pickup_date, b.return_date, b.id),
      'balance', case when b.total_amount is null then null else greatest(b.total_amount - b.amount_paid, 0) end)
$$;

create or replace function public.admin_dashboard() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare t date := public.manila_today();
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();
  return jsonb_build_object(
    'today', t,
    'total', (select count(*) from public.bookings),
    'pending', (select count(*) from public.bookings where status = 'pending'),
    'approved', (select count(*) from public.bookings where status = 'approved'),
    'rejected', (select count(*) from public.bookings where status = 'rejected'),
    'cancelled', (select count(*) from public.bookings where status = 'cancelled'),
    'expired', (select count(*) from public.bookings where status = 'expired'),
    'completed', (select count(*) from public.bookings where status = 'completed'),
    'unpaid', (select count(*) from public.bookings where status in ('approved','completed') and payment_status in ('unpaid','partial')),
    'out_today', (select count(*) from public.bookings where status = 'approved' and t between pickup_date and return_date),
    'vehicles', (select count(*) from public.vehicles where is_listed),
    'vehicles_available', (select count(*) from public.vehicles where is_listed and is_available));
end $$;

create or replace function public.admin_list_bookings(p_status text default null, p_search text default null,
                                                      p_payment text default null, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare q text := nullif(btrim(coalesce(p_search,'')), ''); res jsonb; total int;
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();
  with f as (
    select b.* from public.bookings b
      join public.customers c on c.id = b.customer_id
      left join public.vehicles v on v.id = b.vehicle_id
     where (p_status is null or p_status = '' or b.status = p_status)
       and (p_payment is null or p_payment = '' or b.payment_status = p_payment)
       and (q is null or b.ref ilike '%' || q || '%' or c.full_name ilike '%' || q || '%'
            or c.phone ilike '%' || regexp_replace(q, '[^0-9+]', '', 'g') || '%' and regexp_replace(q, '[^0-9+]', '', 'g') <> ''
            or coalesce(v.name,'') ilike '%' || q || '%')
  )
  select (select count(*) from f),
         coalesce(jsonb_agg(public.admin_booking_json(p) order by
                    case when p.status = 'pending' then 0 else 1 end, p.created_at desc), '[]'::jsonb)
    into total, res
    from (select * from f order by case when status = 'pending' then 0 else 1 end, created_at desc
          limit least(greatest(p_limit,1),200) offset greatest(p_offset,0)) p;
  return jsonb_build_object('total', total, 'rows', res);
end $$;

create or replace function public.admin_get_booking(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();
  select * into b from public.bookings where id = p_id;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  return public.admin_booking_json(b) || jsonb_build_object(
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from public.booking_events e where e.booking_id = b.id), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at) from public.notification_log n where n.booking_id = b.id), '[]'::jsonb),
    'candidates', coalesce((
      select jsonb_agg(public.vehicle_json(v) || jsonb_build_object(
               'free', v.is_available and public.vehicle_is_free(v.id, b.pickup_date, b.return_date, b.id))
             order by (v.is_available and public.vehicle_is_free(v.id, b.pickup_date, b.return_date, b.id)) desc, v.sort_order, v.name)
        from public.vehicles v
       where v.is_listed and (b.any_category is null or v.category = b.any_category or v.id = b.vehicle_id)), '[]'::jsonb),
    'customer_history', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'ref', o.ref, 'status', o.status, 'pickup_date', o.pickup_date, 'return_date', o.return_date) order by o.created_at desc)
        from public.bookings o where o.customer_id = b.customer_id and o.id <> b.id), '[]'::jsonb));
end $$;

create or replace function public.admin_approve_booking(p_id uuid, p_vehicle_id uuid default null, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings; v public.vehicles; v_target uuid;
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();

  select * into b from public.bookings where id = p_id for update;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  if b.status = 'expired' then
    perform public.raise_app_error('EXPIRED', 'This request expired before it was approved. Ask the customer to send a new request.');
  end if;
  if b.status <> 'pending' then
    perform public.raise_app_error('INVALID_STATUS', 'Only pending requests can be approved. This one is ' || b.status || '.');
  end if;

  v_target := coalesce(p_vehicle_id, b.vehicle_id);
  if v_target is null then
    -- "Any available vehicle": pick the first free one (lowest sort order, then lowest rate).
    select x.id into v_target from public.vehicles x
     where x.is_listed and x.is_available
       and (b.any_category is null or x.category = b.any_category)
       and public.vehicle_is_free(x.id, b.pickup_date, b.return_date, b.id)
     order by x.sort_order, x.daily_rate, x.name
     limit 1;
    if v_target is null then
      perform public.raise_app_error('NO_VEHICLE_AVAILABLE', 'No vehicle is free for these dates. Reject the request or free up a vehicle.');
    end if;
  end if;

  -- Serialize approvals per vehicle.
  select * into v from public.vehicles where id = v_target for update;
  if not found or not v.is_listed then perform public.raise_app_error('INVALID_VEHICLE', 'That vehicle no longer exists.'); end if;
  if not v.is_available then
    perform public.raise_app_error('VEHICLE_UNAVAILABLE', v.name || ' is switched off as unavailable. Turn it back on or choose another vehicle.');
  end if;
  if not public.vehicle_is_free(v.id, b.pickup_date, b.return_date, b.id) then
    perform public.raise_app_error('DATE_CONFLICT', v.name || ' already has an approved booking on these dates.');
  end if;

  begin
    update public.bookings
       set status = 'approved', vehicle_id = v.id, daily_rate = v.daily_rate,
           total_amount = v.daily_rate * public.rental_days(b.pickup_date, b.return_date),
           decided_at = now(), decided_by = auth.uid(),
           admin_note = coalesce(nullif(btrim(coalesce(p_note,'')),''), admin_note)
     where id = b.id
    returning * into b;
  exception when exclusion_violation then
    perform public.raise_app_error('DATE_CONFLICT', v.name || ' already has an approved booking on these dates.');
  end;

  perform public.log_booking_event(b.id, 'approved', 'pending', 'approved', 'Vehicle: ' || v.name || coalesce(' — ' || nullif(btrim(coalesce(p_note,'')),''), ''));
  return public.admin_booking_json(b);
end $$;

create or replace function public.admin_set_status(p_id uuid, p_status text, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings; v_from text;
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();
  select * into b from public.bookings where id = p_id for update;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  v_from := b.status;

  if p_status = 'rejected' and v_from <> 'pending' then
    perform public.raise_app_error('INVALID_STATUS', 'Only pending requests can be rejected.');
  elsif p_status = 'cancelled' and v_from not in ('pending','approved') then
    perform public.raise_app_error('INVALID_STATUS', 'Only pending or approved bookings can be cancelled.');
  elsif p_status = 'completed' and v_from <> 'approved' then
    perform public.raise_app_error('INVALID_STATUS', 'Only approved bookings can be marked as completed.');
  elsif p_status not in ('rejected','cancelled','completed') then
    perform public.raise_app_error('INVALID_STATUS', 'Unknown status.');
  end if;

  update public.bookings
     set status = p_status,
         decision_reason = case when p_status in ('rejected','cancelled') then nullif(btrim(coalesce(p_reason,'')),'') else decision_reason end,
         decided_at = case when p_status = 'rejected' then now() else decided_at end,
         decided_by = case when p_status = 'rejected' then auth.uid() else decided_by end
   where id = b.id returning * into b;

  perform public.log_booking_event(b.id, p_status, v_from, p_status, p_reason);
  return public.admin_booking_json(b);
end $$;

create or replace function public.admin_update_payment(p_id uuid, p_payment_status text, p_amount_paid numeric, p_total_amount numeric default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings; v_old text;
begin
  perform public.require_admin();
  if p_payment_status not in ('unpaid','partial','paid','refunded') then
    perform public.raise_app_error('INVALID_PAYMENT', 'Unknown payment status.');
  end if;
  if p_amount_paid is null or p_amount_paid < 0 or p_amount_paid > 10000000 then
    perform public.raise_app_error('INVALID_PAYMENT', 'Enter a valid amount paid.');
  end if;
  select * into b from public.bookings where id = p_id for update;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  v_old := b.payment_status || ' ₱' || b.amount_paid;
  if p_total_amount is not null and (p_total_amount < 0 or p_total_amount > 10000000) then
    perform public.raise_app_error('INVALID_PAYMENT', 'Enter a valid total price.');
  end if;
  update public.bookings set payment_status = p_payment_status, amount_paid = p_amount_paid,
         total_amount = coalesce(p_total_amount, total_amount)
   where id = p_id returning * into b;
  perform public.log_booking_event(b.id, 'payment', null, null, v_old || ' → ' || p_payment_status || ' ₱' || p_amount_paid
          || case when p_total_amount is not null then ' (total ₱' || p_total_amount || ')' else '' end);
  return public.admin_booking_json(b);
end $$;

create or replace function public.admin_update_note(p_id uuid, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  perform public.require_admin();
  if char_length(coalesce(p_note,'')) > 2000 then perform public.raise_app_error('INVALID_NOTE', 'Note is too long.'); end if;
  update public.bookings set admin_note = nullif(btrim(coalesce(p_note,'')),'') where id = p_id returning * into b;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  return public.admin_booking_json(b);
end $$;

create or replace function public.admin_list_vehicles() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t date := public.manila_today();
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(to_jsonb(v) || jsonb_build_object(
             'out_now', exists (select 1 from public.bookings b where b.vehicle_id = v.id and b.status = 'approved' and t between b.pickup_date and b.return_date),
             'upcoming', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'ref', b.ref, 'pickup_date', b.pickup_date, 'return_date', b.return_date, 'customer', c.full_name) order by b.pickup_date), '[]'::jsonb)
                            from public.bookings b join public.customers c on c.id = b.customer_id
                           where b.vehicle_id = v.id and b.status = 'approved' and b.return_date >= t))
           order by v.is_listed desc, v.sort_order, v.name)
      from public.vehicles v), '[]'::jsonb);
end $$;

create or replace function public.admin_save_vehicle(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v public.vehicles; v_id uuid := nullif(p->>'id','')::uuid;
begin
  perform public.require_admin();
  if char_length(btrim(coalesce(p->>'name',''))) < 2 then perform public.raise_app_error('INVALID_VEHICLE', 'Enter a vehicle name.'); end if;
  if coalesce(p->>'category','car') not in ('car','van','pickup','motorcycle') then perform public.raise_app_error('INVALID_VEHICLE', 'Choose car, van, pick-up or motorcycle.'); end if;
  if (p->>'seats') is null or (p->>'seats')::int not between 1 and 30 then perform public.raise_app_error('INVALID_VEHICLE', 'Seats must be between 1 and 30.'); end if;
  if nullif(p->>'daily_rate','') is not null and (p->>'daily_rate')::numeric < 0 then perform public.raise_app_error('INVALID_VEHICLE', 'The daily rate cannot be negative.'); end if;

  if v_id is null then
    insert into public.vehicles(name, model, category, seats, transmission, daily_rate, photo_path, description, is_available, is_listed, sort_order)
    values (btrim(p->>'name'), nullif(btrim(coalesce(p->>'model','')),''), coalesce(p->>'category','car'), (p->>'seats')::int,
            nullif(p->>'transmission',''), nullif(p->>'daily_rate','')::numeric, nullif(p->>'photo_path',''),
            nullif(btrim(coalesce(p->>'description','')),''), coalesce((p->>'is_available')::boolean, true),
            coalesce((p->>'is_listed')::boolean, true), coalesce((p->>'sort_order')::int, 0))
    returning * into v;
  else
    update public.vehicles set
      name = btrim(p->>'name'), model = nullif(btrim(coalesce(p->>'model','')),''), category = coalesce(p->>'category','car'),
      seats = (p->>'seats')::int, transmission = nullif(p->>'transmission',''), daily_rate = nullif(p->>'daily_rate','')::numeric,
      photo_path = case when p ? 'photo_path' then nullif(p->>'photo_path','') else photo_path end,
      description = nullif(btrim(coalesce(p->>'description','')),''),
      is_available = coalesce((p->>'is_available')::boolean, is_available),
      is_listed = coalesce((p->>'is_listed')::boolean, is_listed),
      sort_order = coalesce((p->>'sort_order')::int, sort_order)
    where id = v_id returning * into v;
    if not found then perform public.raise_app_error('NOT_FOUND', 'Vehicle not found.'); end if;
  end if;
  return to_jsonb(v);
end $$;

-- Deletes a vehicle with no booking history; otherwise archives it (hidden from the site).
create or replace function public.admin_remove_vehicle(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.bookings where vehicle_id = p_id or requested_vehicle_id = p_id) then
    if exists (select 1 from public.bookings where vehicle_id = p_id and status = 'approved' and return_date >= public.manila_today()) then
      perform public.raise_app_error('VEHICLE_IN_USE', 'This vehicle has upcoming approved bookings. Cancel or move them first.');
    end if;
    update public.vehicles set is_listed = false, is_available = false where id = p_id;
    return jsonb_build_object('archived', true);
  end if;
  delete from public.vehicles where id = p_id;
  return jsonb_build_object('deleted', true);
end $$;

create or replace function public.admin_schedule(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.require_admin();
  if p_to < p_from or p_to - p_from > 120 then perform public.raise_app_error('INVALID_DATES', 'Choose a range of up to 120 days.'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', b.id, 'ref', b.ref, 'status', b.status, 'vehicle_id', b.vehicle_id,
                                        'pickup_date', b.pickup_date, 'return_date', b.return_date, 'customer', c.full_name)
                     order by b.pickup_date)
      from public.bookings b join public.customers c on c.id = b.customer_id
     where b.status in ('approved','completed','pending') and b.vehicle_id is not null
       and daterange(b.pickup_date, b.return_date, '[]') && daterange(p_from, p_to, '[]')), '[]'::jsonb);
end $$;

create or replace function public.admin_list_customers(p_search text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := nullif(btrim(coalesce(p_search,'')), '');
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(x order by x->>'last_booking' desc nulls last) from (
      select to_jsonb(c) || jsonb_build_object(
               'bookings', count(b.id),
               'approved', count(b.id) filter (where b.status in ('approved','completed')),
               'unpaid', count(b.id) filter (where b.status in ('approved','completed') and b.payment_status in ('unpaid','partial')),
               'last_booking', max(b.created_at)) as x
        from public.customers c left join public.bookings b on b.customer_id = c.id
       where q is null or c.full_name ilike '%'||q||'%' or c.phone ilike '%'||q||'%' or coalesce(c.email,'') ilike '%'||q||'%'
       group by c.id limit 500) s), '[]'::jsonb);
end $$;

create or replace function public.admin_save_settings(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare s public.site_settings;
begin
  perform public.require_admin();
  if char_length(btrim(coalesce(p->>'business_name',''))) < 2 then perform public.raise_app_error('INVALID_SETTINGS', 'Enter the business name.'); end if;
  if coalesce(p->>'facebook_url','') <> '' and (p->>'facebook_url') !~ '^https://([a-z0-9-]+\.)?(facebook\.com|fb\.com|m\.me)/' then
    perform public.raise_app_error('INVALID_SETTINGS', 'The Facebook link must start with https://www.facebook.com/');
  end if;
  insert into public.site_settings(id, business_name, tagline, contact_names, phone_primary, phone_secondary, facebook_url, location, map_url, hero_photo_path)
  values (1, btrim(p->>'business_name'), nullif(btrim(coalesce(p->>'tagline','')),''), nullif(btrim(coalesce(p->>'contact_names','')),''),
          nullif(btrim(coalesce(p->>'phone_primary','')),''), nullif(btrim(coalesce(p->>'phone_secondary','')),''),
          nullif(btrim(coalesce(p->>'facebook_url','')),''), nullif(btrim(coalesce(p->>'location','')),''),
          nullif(btrim(coalesce(p->>'map_url','')),''), nullif(p->>'hero_photo_path',''))
  on conflict (id) do update set
    business_name = excluded.business_name, tagline = excluded.tagline, contact_names = excluded.contact_names,
    phone_primary = excluded.phone_primary, phone_secondary = excluded.phone_secondary, facebook_url = excluded.facebook_url,
    location = excluded.location, map_url = excluded.map_url,
    hero_photo_path = case when p ? 'hero_photo_path' then excluded.hero_photo_path else public.site_settings.hero_photo_path end,
    updated_at = now()
  returning * into s;
  return to_jsonb(s);
end $$;

-- ---------------------------------------------------------------------------
-- SERVICE functions (used only by the notify Edge Function with the service role)
-- ---------------------------------------------------------------------------
create or replace function public.service_pending_notifications(p_booking uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare b public.bookings; c public.customers; v public.vehicles; rv public.vehicles; s public.site_settings;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role' and current_user <> 'service_role' then
    perform public.raise_app_error('NOT_AUTHORIZED', 'Service role required.');
  end if;
  select * into b from public.bookings where id = p_booking;
  if not found then return null; end if;
  select * into c from public.customers where id = b.customer_id;
  select * into v from public.vehicles where id = b.vehicle_id;
  select * into rv from public.vehicles where id = b.requested_vehicle_id;
  select * into s from public.site_settings where id = 1;
  return jsonb_build_object(
    'booking', to_jsonb(b) || jsonb_build_object('days', public.rental_days(b.pickup_date, b.return_date)),
    'customer', to_jsonb(c), 'vehicle', to_jsonb(v), 'requested_vehicle', to_jsonb(rv), 'site', to_jsonb(s),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('event', n.event, 'channel', n.channel, 'audience', n.audience))
                        from public.notification_log n where n.booking_id = b.id and n.status = 'sent'), '[]'::jsonb));
end $$;

create or replace function public.service_log_notification(p_booking uuid, p_event text, p_channel text, p_audience text,
                                                           p_recipient text, p_status text, p_detail text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role' and current_user <> 'service_role' then
    perform public.raise_app_error('NOT_AUTHORIZED', 'Service role required.');
  end if;
  insert into public.notification_log(booking_id, event, channel, audience, recipient, status, detail)
  values (p_booking, p_event, p_channel, p_audience, p_recipient, p_status, left(p_detail, 500))
  on conflict do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

-- The API roles must be able to see the schema to call the functions below
-- (needed when "Automatically expose new tables" is turned off in Supabase).
grant usage on schema public to anon, authenticated, service_role;

grant execute on function public.get_site()                           to anon, authenticated;
grant execute on function public.get_fleet(date, date)                to anon, authenticated;
grant execute on function public.submit_booking(text,text,text,uuid,text,date,date,text,text,text) to anon, authenticated;
grant execute on function public.check_booking(text, text)            to anon, authenticated;
grant execute on function public.is_admin()                           to authenticated;
grant execute on function public.admin_whoami()                       to authenticated;
grant execute on function public.admin_dashboard()                    to authenticated;
grant execute on function public.admin_list_bookings(text,text,text,int,int) to authenticated;
grant execute on function public.admin_get_booking(uuid)              to authenticated;
grant execute on function public.admin_approve_booking(uuid,uuid,text) to authenticated;
grant execute on function public.admin_set_status(uuid,text,text)     to authenticated;
grant execute on function public.admin_update_payment(uuid,text,numeric,numeric) to authenticated;
grant execute on function public.admin_update_note(uuid,text)         to authenticated;
grant execute on function public.admin_list_vehicles()                to authenticated;
grant execute on function public.admin_save_vehicle(jsonb)            to authenticated;
grant execute on function public.admin_remove_vehicle(uuid)           to authenticated;
grant execute on function public.admin_schedule(date,date)            to authenticated;
grant execute on function public.admin_list_customers(text)           to authenticated;
grant execute on function public.admin_save_settings(jsonb)           to authenticated;
grant execute on function public.service_pending_notifications(uuid)  to service_role;
grant execute on function public.service_log_notification(uuid,text,text,text,text,text,text) to service_role;
grant execute on function public.expire_pending_bookings()            to service_role;

-- Functions used inside RLS policies / other definer functions must stay callable.
grant execute on function public.manila_today() to anon, authenticated, service_role;
grant execute on function public.rental_days(date,date) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Business details (from the N&N logo). Editable later in Admin > Settings.
-- ---------------------------------------------------------------------------
insert into public.site_settings(id, business_name, tagline, contact_names, phone_primary, phone_secondary, location, facebook_url)
values (1, 'N&N Car and Motorcycle Rental Services', 'Safe Ride · Reliable · Affordable',
        'Nico Engreso or Arlene Engreso', '0916 506 5410', '0927 403 4617', 'Pob. Mabinay, Negros Oriental',
        'https://www.facebook.com/profile.php?id=61574849875026')
on conflict (id) do nothing;

-- ===== 20261116000200_storage.sql =====
-- Public photo bucket for vehicle and hero photos. Anyone can view; only admins can upload, replace or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vehicle-photos', 'vehicle-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "vehicle photos admin insert" on storage.objects;
create policy "vehicle photos admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'vehicle-photos' and public.is_admin());

drop policy if exists "vehicle photos admin update" on storage.objects;
create policy "vehicle photos admin update" on storage.objects for update to authenticated
  using (bucket_id = 'vehicle-photos' and public.is_admin())
  with check (bucket_id = 'vehicle-photos' and public.is_admin());

drop policy if exists "vehicle photos admin delete" on storage.objects;
create policy "vehicle photos admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'vehicle-photos' and public.is_admin());

drop policy if exists "vehicle photos admin select" on storage.objects;
create policy "vehicle photos admin select" on storage.objects for select to authenticated
  using (bucket_id = 'vehicle-photos' and public.is_admin());

-- ===== 20261116000300_expiry_job.sql =====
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

-- ===== 20261116000400_seed_fleet.sql =====
-- Starting fleet from the N&N "Available Units for Rent" poster.
-- Photos ship with the website (public/assets/fleet/). The owner can replace them,
-- set daily rates (left empty because the poster lists none) and adjust seats in Admin > Vehicles.
-- Seats are the standard capacity for each model; please confirm.
-- Runs only when there are no vehicles yet, so it never overwrites the owner's edits.
insert into public.vehicles (name, model, category, seats, transmission, daily_rate, photo_path, sort_order)
select * from (values
  ('Toyota Hiace Commuter Deluxe (Gray)',  '2025 · Gray',             'van',        15, null,        null::numeric, 'assets/fleet/hiace-gray.webp',       10),
  ('Toyota Hiace Commuter Deluxe (White)', '2025 · White',            'van',        15, null,        null,          'assets/fleet/hiace-white.webp',      20),
  ('Mitsubishi Xpander',                   '2025 · Metallic Silver',  'car',         7, 'automatic', null,          'assets/fleet/xpander-silver.webp',   30),
  ('Toyota Avanza',                        '2025 · Metallic Red',     'car',         7, 'automatic', null,          'assets/fleet/avanza-red.webp',       40),
  ('Toyota Hilux',                         '2026 · Metallic Silver',  'pickup',      5, null,        null,          'assets/fleet/hilux-silver.webp',     50),
  ('Nissan Navara',                        'White',                   'pickup',      5, 'automatic', null,          'assets/fleet/navara-white.webp',     60),
  ('Toyota Vios (Silver)',                 '2026 · Metallic Silver',  'car',         5, 'automatic', null,          'assets/fleet/vios-silver.webp',      70),
  ('Toyota Vios (Gray)',                   '2025 · Metallic Gray',    'car',         5, 'automatic', null,          'assets/fleet/vios-gray.webp',        80),
  ('Mitsubishi Mirage G4',                 '2025 · Metallic Silver',  'car',         5, 'automatic', null,          'assets/fleet/mirage-g4-silver.webp', 90),
  ('Toyota Wigo',                          '2026 · Metallic Gray',    'car',         5, 'automatic', null,          'assets/fleet/wigo-gray.webp',       100),
  ('Suzuki Dzire Hybrid',                  '2026 · Red',              'car',         5, 'automatic', null,          'assets/fleet/dzire-red.webp',       110),
  ('Yamaha Aerox',                         null,                      'motorcycle',  2, 'automatic', null,          'assets/fleet/aerox.webp',           120),
  ('Honda Click 160',                      '160cc',                   'motorcycle',  2, 'automatic', null,          'assets/fleet/click-160.webp',       130),
  ('Honda Beat',                           null,                      'motorcycle',  2, 'automatic', null,          'assets/fleet/beat.webp',            140),
  ('Yamaha Fazzio',                        null,                      'motorcycle',  2, 'automatic', null,          'assets/fleet/fazzio.webp',          150)
) as v(name, model, category, seats, transmission, daily_rate, photo_path, sort_order)
where not exists (select 1 from public.vehicles);

-- ===== 20261116000500_hardening.sql =====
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

-- ===== 20261116000600_down_payment.sql =====
-- Down payment (GCash / bank transfer, confirmed by the owner). Safe to run more than once.
--
-- Flow:
--   pending --(owner approves)--> awaiting_payment --(owner confirms down payment)--> approved
--                                   |  dates are HELD while waiting
--                                   '--(deadline passes)--> expired (dates released)
-- Down payment (30%) and the time allowed to pay (12 hours) can be changed in Admin > Settings.
-- 0% skips this step: approval confirms the booking straight away.

-- ---------------------------------------------------------------------------
-- Settings and booking columns
-- ---------------------------------------------------------------------------
alter table public.site_settings
  add column if not exists downpayment_percent int not null default 30,
  add column if not exists payment_deadline_hours int not null default 12,
  add column if not exists gcash_name text,
  add column if not exists gcash_number text,
  add column if not exists bank_name text,
  add column if not exists bank_account_name text,
  add column if not exists bank_account_number text,
  add column if not exists payment_instructions text,   -- optional extra notes
  add column if not exists refund_policy text;

do $$ begin
  alter table public.site_settings add constraint site_settings_dp_ok check (downpayment_percent between 0 and 100);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.site_settings add constraint site_settings_deadline_ok check (payment_deadline_hours between 1 and 168);
exception when duplicate_object then null; end $$;

alter table public.bookings
  add column if not exists downpayment_due numeric(10,2),
  add column if not exists payment_deadline timestamptz,
  add column if not exists proof_reference text,
  add column if not exists proof_path text,
  add column if not exists proof_submitted_at timestamptz;

-- New status + the double-booking rule now also covers bookings waiting for a down payment.
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('pending','awaiting_payment','approved','rejected','cancelled','expired','completed'));
alter table public.bookings drop constraint if exists bookings_approved_has_vehicle;
alter table public.bookings add constraint bookings_approved_has_vehicle
  check (status not in ('awaiting_payment','approved','completed') or vehicle_id is not null);
alter table public.bookings drop constraint if exists bookings_no_overlap;
alter table public.bookings add constraint bookings_no_overlap exclude using gist (
  vehicle_id with =,
  daterange(pickup_date, return_date, '[]') with &&
) where (status in ('awaiting_payment','approved','completed'));

-- ---------------------------------------------------------------------------
-- Private storage for payment receipts (only admins can view them)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- A customer may upload a receipt only into the folder named after a booking
-- that is waiting for a down payment, at most 3 files per booking.
create or replace function public.can_upload_proof(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.bookings b
     where b.ref = split_part(p_name, '/', 1)
       and b.status = 'awaiting_payment'
       and b.payment_deadline > now())
   and (select count(*) from storage.objects o
         where o.bucket_id = 'payment-proofs' and split_part(o.name, '/', 1) = split_part(p_name, '/', 1)) < 3
   and p_name ~ '^NN-[0-9]{6}-[A-Z2-9]{5}/[A-Za-z0-9-]{8,64}\.(jpg|png|webp)$'
$$;
grant execute on function public.can_upload_proof(text) to anon, authenticated;

drop policy if exists "payment proofs customer upload" on storage.objects;
create policy "payment proofs customer upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'payment-proofs' and public.can_upload_proof(name));
drop policy if exists "payment proofs admin read" on storage.objects;
create policy "payment proofs admin read" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.is_admin());
drop policy if exists "payment proofs admin delete" on storage.objects;
create policy "payment proofs admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and public.is_admin());

-- ---------------------------------------------------------------------------
-- Availability + expiry now account for the down payment hold
-- ---------------------------------------------------------------------------
create or replace function public.vehicle_is_free(p_vehicle uuid, p_pickup date, p_return date, p_ignore_booking uuid default null)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (
    select 1 from public.bookings b
     where b.vehicle_id = p_vehicle
       and b.status in ('awaiting_payment','approved','completed')
       and (p_ignore_booking is null or b.id <> p_ignore_booking)
       and daterange(b.pickup_date, b.return_date, '[]') && daterange(p_pickup, p_return, '[]')
  )
$$;

create or replace function public.expire_pending_bookings() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int := 0; r record;
begin
  for r in
    update public.bookings set status = 'expired'
     where status = 'pending' and expires_at <= now()
    returning id
  loop
    insert into public.booking_events(booking_id, event, from_status, to_status, note)
    values (r.id, 'expired', 'pending', 'expired', 'No decision before the request expired');
    n := n + 1;
  end loop;
  for r in
    update public.bookings set status = 'expired'
     where status = 'awaiting_payment' and payment_deadline <= now()
    returning id
  loop
    insert into public.booking_events(booking_id, event, from_status, to_status, note)
    values (r.id, 'expired', 'awaiting_payment', 'expired', 'Down payment not confirmed before the deadline; dates released');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Owner approves -> asks for the down payment (or confirms directly at 0%)
-- ---------------------------------------------------------------------------
drop function if exists public.admin_approve_booking(uuid, uuid, text);
create or replace function public.admin_approve_booking(p_id uuid, p_vehicle_id uuid default null, p_note text default null, p_total numeric default null)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings; v public.vehicles; v_target uuid; v_total numeric; s public.site_settings; v_status text; v_due numeric;
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();

  select * into b from public.bookings where id = p_id for update;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  if b.status = 'expired' then
    perform public.raise_app_error('EXPIRED', 'This request expired before it was approved. Ask the customer to send a new request.');
  end if;
  if b.status <> 'pending' then
    perform public.raise_app_error('INVALID_STATUS', 'Only pending requests can be approved. This one is ' || replace(b.status, '_', ' ') || '.');
  end if;
  if p_total is not null and (p_total < 0 or p_total > 10000000) then
    perform public.raise_app_error('INVALID_PAYMENT', 'Enter a valid total price.');
  end if;

  v_target := coalesce(p_vehicle_id, b.vehicle_id);
  if v_target is null then
    select x.id into v_target from public.vehicles x
     where x.is_listed and x.is_available
       and (b.any_category is null or x.category = b.any_category)
       and public.vehicle_is_free(x.id, b.pickup_date, b.return_date, b.id)
     order by x.sort_order, x.daily_rate nulls last, x.name
     limit 1;
    if v_target is null then
      perform public.raise_app_error('NO_VEHICLE_AVAILABLE', 'No vehicle is free for these dates. Reject the request or free up a vehicle.');
    end if;
  end if;

  select * into v from public.vehicles where id = v_target for update;
  if not found or not v.is_listed then perform public.raise_app_error('INVALID_VEHICLE', 'That vehicle no longer exists.'); end if;
  if not v.is_available then
    perform public.raise_app_error('VEHICLE_UNAVAILABLE', v.name || ' is switched off as unavailable. Turn it back on or choose another vehicle.');
  end if;
  if not public.vehicle_is_free(v.id, b.pickup_date, b.return_date, b.id) then
    perform public.raise_app_error('DATE_CONFLICT', v.name || ' already has a booking on these dates.');
  end if;

  v_total := coalesce(p_total, v.daily_rate * public.rental_days(b.pickup_date, b.return_date));
  select * into s from public.site_settings where id = 1;
  if coalesce(s.downpayment_percent, 0) > 0 then
    if v_total is null then
      perform public.raise_app_error('TOTAL_REQUIRED', v.name || ' has no daily rate. Enter the total price so the down payment can be calculated.');
    end if;
    v_status := 'awaiting_payment';
    v_due := round(v_total * s.downpayment_percent / 100.0, 0);
  else
    v_status := 'approved';
  end if;

  begin
    update public.bookings
       set status = v_status, vehicle_id = v.id, daily_rate = v.daily_rate, total_amount = v_total,
           downpayment_due = v_due,
           payment_deadline = case when v_status = 'awaiting_payment' then now() + make_interval(hours => s.payment_deadline_hours) end,
           decided_at = now(), decided_by = auth.uid(),
           admin_note = coalesce(nullif(btrim(coalesce(p_note,'')),''), admin_note)
     where id = b.id
    returning * into b;
  exception when exclusion_violation then
    perform public.raise_app_error('DATE_CONFLICT', v.name || ' already has a booking on these dates.');
  end;

  perform public.log_booking_event(b.id, case when v_status = 'awaiting_payment' then 'awaiting_payment' else 'approved' end, 'pending', v_status,
    'Vehicle: ' || v.name || case when v_due is not null then ' · down payment ₱' || v_due || ' of ₱' || v_total else '' end);
  return public.admin_booking_json(b);
end $$;

-- Owner confirms the down payment was received -> booking is confirmed.
create or replace function public.admin_confirm_payment(p_id uuid, p_amount numeric) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();
  select * into b from public.bookings where id = p_id for update;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  if b.status = 'expired' then
    perform public.raise_app_error('EXPIRED', 'The payment deadline has passed and the dates were released. Ask the customer to send a new request.');
  end if;
  if b.status <> 'awaiting_payment' then
    perform public.raise_app_error('INVALID_STATUS', 'This booking is not waiting for a down payment.');
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000000 then
    perform public.raise_app_error('INVALID_PAYMENT', 'Enter the amount you received.');
  end if;
  update public.bookings
     set status = 'approved', amount_paid = p_amount,
         payment_status = case when total_amount is not null and p_amount >= total_amount then 'paid' else 'partial' end
   where id = b.id returning * into b;
  perform public.log_booking_event(b.id, 'approved', 'awaiting_payment', 'approved', 'Down payment received: ₱' || p_amount);
  return public.admin_booking_json(b);
end $$;

-- Signed URL for the owner to view a receipt is created by the dashboard (storage policy: admin read).

create or replace function public.admin_set_status(p_id uuid, p_status text, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings; v_from text;
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();
  select * into b from public.bookings where id = p_id for update;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  v_from := b.status;

  if p_status = 'rejected' and v_from <> 'pending' then
    perform public.raise_app_error('INVALID_STATUS', 'Only pending requests can be rejected.');
  elsif p_status = 'cancelled' and v_from not in ('pending','awaiting_payment','approved') then
    perform public.raise_app_error('INVALID_STATUS', 'Only pending, awaiting-payment or approved bookings can be cancelled.');
  elsif p_status = 'completed' and v_from <> 'approved' then
    perform public.raise_app_error('INVALID_STATUS', 'Only approved bookings can be marked as completed.');
  elsif p_status not in ('rejected','cancelled','completed') then
    perform public.raise_app_error('INVALID_STATUS', 'Unknown status.');
  end if;

  update public.bookings
     set status = p_status,
         decision_reason = case when p_status in ('rejected','cancelled') then nullif(btrim(coalesce(p_reason,'')),'') else decision_reason end,
         decided_at = case when p_status = 'rejected' then now() else decided_at end,
         decided_by = case when p_status = 'rejected' then auth.uid() else decided_by end
   where id = b.id returning * into b;

  perform public.log_booking_event(b.id, p_status, v_from, p_status, p_reason);
  return public.admin_booking_json(b);
end $$;

-- ---------------------------------------------------------------------------
-- Customer: see what to pay, and send the receipt
-- ---------------------------------------------------------------------------
create or replace function public.check_booking(p_ref text, p_phone text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare r record; s public.site_settings;
begin
  perform public.expire_pending_bookings();
  select b.ref, b.status, b.pickup_date, b.return_date, b.pickup_location, b.total_amount, b.payment_status, b.amount_paid,
         b.decision_reason, b.expires_at, v.name as vehicle, b.wants_any, b.any_category,
         b.downpayment_due, b.payment_deadline, b.proof_submitted_at
    into r
    from public.bookings b join public.customers c on c.id = b.customer_id
    left join public.vehicles v on v.id = b.vehicle_id
   where b.ref = upper(btrim(coalesce(p_ref,''))) and c.phone = public.normalize_phone(p_phone);
  if not found then
    perform public.raise_app_error('NOT_FOUND', 'No booking matches that reference number and phone number.');
  end if;
  select * into s from public.site_settings where id = 1;
  return to_jsonb(r) || jsonb_build_object(
    'payment', case when r.status = 'awaiting_payment' then jsonb_build_object(
        'gcash_name', s.gcash_name, 'gcash_number', s.gcash_number, 'bank_name', s.bank_name,
        'bank_account_name', s.bank_account_name, 'bank_account_number', s.bank_account_number,
        'notes', s.payment_instructions) end,
    'refund_policy', s.refund_policy,
    'downpayment_percent', s.downpayment_percent);
end $$;

create or replace function public.submit_payment_proof(p_ref text, p_phone text, p_reference text, p_proof_path text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings; v_ref text := upper(btrim(coalesce(p_ref,''))); v_txn text := nullif(btrim(coalesce(p_reference,'')),''); v_path text := nullif(btrim(coalesce(p_proof_path,'')),'');
begin
  perform public.expire_pending_bookings();
  select bk.* into b from public.bookings bk join public.customers c on c.id = bk.customer_id
   where bk.ref = v_ref and c.phone = public.normalize_phone(p_phone) for update of bk;
  if not found then perform public.raise_app_error('NOT_FOUND', 'No booking matches that reference number and phone number.'); end if;
  if b.status = 'expired' then perform public.raise_app_error('EXPIRED', 'The payment deadline has passed. Please call us or send a new request.'); end if;
  if b.status <> 'awaiting_payment' then perform public.raise_app_error('INVALID_STATUS', 'This booking is not waiting for a down payment.'); end if;
  if v_txn is null and v_path is null then
    perform public.raise_app_error('PROOF_REQUIRED', 'Enter the GCash or bank reference number, or attach a screenshot of the receipt.');
  end if;
  if v_txn is not null and char_length(v_txn) > 60 then perform public.raise_app_error('INVALID_REFERENCE', 'The reference number is too long.'); end if;
  if v_path is not null and (v_path not like b.ref || '/%' or not exists (
       select 1 from storage.objects o where o.bucket_id = 'payment-proofs' and o.name = v_path)) then
    perform public.raise_app_error('INVALID_PROOF', 'The receipt upload was not found. Please attach it again.');
  end if;
  update public.bookings
     set proof_reference = coalesce(v_txn, proof_reference), proof_path = coalesce(v_path, proof_path), proof_submitted_at = now()
   where id = b.id returning * into b;
  perform public.log_booking_event(b.id, 'payment_proof', null, null,
    concat_ws(' · ', case when v_txn is not null then 'Reference: ' || v_txn end, case when v_path is not null then 'Receipt screenshot attached' end));
  return jsonb_build_object('id', b.id, 'ref', b.ref, 'status', b.status, 'proof_submitted_at', b.proof_submitted_at);
end $$;

-- ---------------------------------------------------------------------------
-- Dashboard, vehicles, calendar and settings include the new status / fields
-- ---------------------------------------------------------------------------
create or replace function public.admin_dashboard() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare t date := public.manila_today();
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();
  return jsonb_build_object(
    'today', t,
    'total', (select count(*) from public.bookings),
    'pending', (select count(*) from public.bookings where status = 'pending'),
    'awaiting_payment', (select count(*) from public.bookings where status = 'awaiting_payment'),
    'proofs_to_check', (select count(*) from public.bookings where status = 'awaiting_payment' and proof_submitted_at is not null),
    'approved', (select count(*) from public.bookings where status = 'approved'),
    'rejected', (select count(*) from public.bookings where status = 'rejected'),
    'cancelled', (select count(*) from public.bookings where status = 'cancelled'),
    'expired', (select count(*) from public.bookings where status = 'expired'),
    'completed', (select count(*) from public.bookings where status = 'completed'),
    'unpaid', (select count(*) from public.bookings where status in ('approved','completed') and payment_status in ('unpaid','partial')),
    'out_today', (select count(*) from public.bookings where status = 'approved' and t between pickup_date and return_date),
    'vehicles', (select count(*) from public.vehicles where is_listed),
    'vehicles_available', (select count(*) from public.vehicles where is_listed and is_available));
end $$;

create or replace function public.admin_list_vehicles() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t date := public.manila_today();
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(to_jsonb(v) || jsonb_build_object(
             'out_now', exists (select 1 from public.bookings b where b.vehicle_id = v.id and b.status = 'approved' and t between b.pickup_date and b.return_date),
             'upcoming', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'ref', b.ref, 'status', b.status, 'pickup_date', b.pickup_date, 'return_date', b.return_date, 'customer', c.full_name) order by b.pickup_date), '[]'::jsonb)
                            from public.bookings b join public.customers c on c.id = b.customer_id
                           where b.vehicle_id = v.id and b.status in ('awaiting_payment','approved') and b.return_date >= t))
           order by v.is_listed desc, v.sort_order, v.name)
      from public.vehicles v), '[]'::jsonb);
end $$;

create or replace function public.admin_remove_vehicle(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.bookings where vehicle_id = p_id or requested_vehicle_id = p_id) then
    if exists (select 1 from public.bookings where vehicle_id = p_id and status in ('awaiting_payment','approved') and return_date >= public.manila_today()) then
      perform public.raise_app_error('VEHICLE_IN_USE', 'This vehicle has upcoming bookings. Cancel or move them first.');
    end if;
    update public.vehicles set is_listed = false, is_available = false where id = p_id;
    return jsonb_build_object('archived', true);
  end if;
  delete from public.vehicles where id = p_id;
  return jsonb_build_object('deleted', true);
end $$;

create or replace function public.admin_schedule(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.require_admin();
  if p_to < p_from or p_to - p_from > 120 then perform public.raise_app_error('INVALID_DATES', 'Choose a range of up to 120 days.'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', b.id, 'ref', b.ref, 'status', b.status, 'vehicle_id', b.vehicle_id,
                                        'pickup_date', b.pickup_date, 'return_date', b.return_date, 'customer', c.full_name)
                     order by b.pickup_date)
      from public.bookings b join public.customers c on c.id = b.customer_id
     where b.status in ('approved','completed','pending','awaiting_payment') and b.vehicle_id is not null
       and daterange(b.pickup_date, b.return_date, '[]') && daterange(p_from, p_to, '[]')), '[]'::jsonb);
end $$;

create or replace function public.admin_save_settings(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare s public.site_settings; v_pct int; v_hours int;
begin
  perform public.require_admin();
  if char_length(btrim(coalesce(p->>'business_name',''))) < 2 then perform public.raise_app_error('INVALID_SETTINGS', 'Enter the business name.'); end if;
  if coalesce(p->>'facebook_url','') <> '' and (p->>'facebook_url') !~ '^https://([a-z0-9-]+\.)?(facebook\.com|fb\.com|m\.me)/' then
    perform public.raise_app_error('INVALID_SETTINGS', 'The Facebook link must start with https://www.facebook.com/');
  end if;
  v_pct := coalesce(nullif(p->>'downpayment_percent','')::int, (select downpayment_percent from public.site_settings where id = 1), 30);
  v_hours := coalesce(nullif(p->>'payment_deadline_hours','')::int, (select payment_deadline_hours from public.site_settings where id = 1), 12);
  if v_pct not between 0 and 100 then perform public.raise_app_error('INVALID_SETTINGS', 'Down payment must be between 0% and 100%.'); end if;
  if v_hours not between 1 and 168 then perform public.raise_app_error('INVALID_SETTINGS', 'Time to pay must be between 1 and 168 hours.'); end if;
  if coalesce(p->>'gcash_number','') <> '' and public.normalize_phone(p->>'gcash_number') is null then
    perform public.raise_app_error('INVALID_SETTINGS', 'The GCash number should be a mobile number like 0916 506 5410.');
  end if;
  if char_length(coalesce(p->>'payment_instructions','')) > 1000 or char_length(coalesce(p->>'refund_policy','')) > 1500
     or greatest(char_length(coalesce(p->>'gcash_name','')), char_length(coalesce(p->>'bank_name','')), char_length(coalesce(p->>'bank_account_name','')), char_length(coalesce(p->>'bank_account_number',''))) > 100 then
    perform public.raise_app_error('INVALID_SETTINGS', 'Payment details or refund policy text is too long.');
  end if;

  insert into public.site_settings(id, business_name, tagline, contact_names, phone_primary, phone_secondary, facebook_url, location, map_url, hero_photo_path,
                                   downpayment_percent, payment_deadline_hours, payment_instructions, refund_policy,
                                   gcash_name, gcash_number, bank_name, bank_account_name, bank_account_number)
  values (1, btrim(p->>'business_name'), nullif(btrim(coalesce(p->>'tagline','')),''), nullif(btrim(coalesce(p->>'contact_names','')),''),
          nullif(btrim(coalesce(p->>'phone_primary','')),''), nullif(btrim(coalesce(p->>'phone_secondary','')),''),
          nullif(btrim(coalesce(p->>'facebook_url','')),''), nullif(btrim(coalesce(p->>'location','')),''),
          nullif(btrim(coalesce(p->>'map_url','')),''), nullif(p->>'hero_photo_path',''),
          v_pct, v_hours, nullif(btrim(coalesce(p->>'payment_instructions','')),''), nullif(btrim(coalesce(p->>'refund_policy','')),''),
          nullif(btrim(coalesce(p->>'gcash_name','')),''), nullif(btrim(coalesce(p->>'gcash_number','')),''), nullif(btrim(coalesce(p->>'bank_name','')),''),
          nullif(btrim(coalesce(p->>'bank_account_name','')),''), nullif(btrim(coalesce(p->>'bank_account_number','')),''))
  on conflict (id) do update set
    business_name = excluded.business_name,
    tagline = case when p ? 'tagline' then excluded.tagline else public.site_settings.tagline end,
    contact_names = excluded.contact_names,
    phone_primary = excluded.phone_primary, phone_secondary = excluded.phone_secondary, facebook_url = excluded.facebook_url,
    location = excluded.location, map_url = excluded.map_url,
    hero_photo_path = case when p ? 'hero_photo_path' then excluded.hero_photo_path else public.site_settings.hero_photo_path end,
    downpayment_percent = excluded.downpayment_percent, payment_deadline_hours = excluded.payment_deadline_hours,
    payment_instructions = case when p ? 'payment_instructions' then excluded.payment_instructions else public.site_settings.payment_instructions end,
    refund_policy = case when p ? 'refund_policy' then excluded.refund_policy else public.site_settings.refund_policy end,
    gcash_name = case when p ? 'gcash_name' then excluded.gcash_name else public.site_settings.gcash_name end,
    gcash_number = case when p ? 'gcash_number' then excluded.gcash_number else public.site_settings.gcash_number end,
    bank_name = case when p ? 'bank_name' then excluded.bank_name else public.site_settings.bank_name end,
    bank_account_name = case when p ? 'bank_account_name' then excluded.bank_account_name else public.site_settings.bank_account_name end,
    bank_account_number = case when p ? 'bank_account_number' then excluded.bank_account_number else public.site_settings.bank_account_number end,
    updated_at = now()
  returning * into s;
  return to_jsonb(s);
end $$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.admin_approve_booking(uuid,uuid,text,numeric) from public, anon;
revoke execute on function public.admin_confirm_payment(uuid,numeric) from public, anon;
revoke execute on function public.submit_payment_proof(text,text,text,text) from public;
grant execute on function public.admin_approve_booking(uuid,uuid,text,numeric) to authenticated;
grant execute on function public.admin_confirm_payment(uuid,numeric)           to authenticated;
grant execute on function public.submit_payment_proof(text,text,text,text)     to anon, authenticated;
revoke execute on function public.vehicle_is_free(uuid,date,date,uuid) from public, anon, authenticated;
revoke execute on function public.expire_pending_bookings() from public, anon, authenticated;
grant execute on function public.expire_pending_bookings() to service_role;

-- Bank and GCash details are shown only to customers whose booking awaits a down payment (check_booking),
-- not to every visitor of the website.
create or replace function public.get_site() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select to_jsonb(s) - 'id' - 'updated_at' - 'gcash_name' - 'gcash_number' - 'bank_name'
                          - 'bank_account_name' - 'bank_account_number' - 'payment_instructions'
                     from public.site_settings s where id = 1), '{}'::jsonb)
$$;

create or replace function public.admin_get_settings() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.require_admin();
  return coalesce((select to_jsonb(s) from public.site_settings s where id = 1), '{}'::jsonb);
end $$;
revoke execute on function public.admin_get_settings() from public, anon;
grant execute on function public.admin_get_settings() to authenticated;

-- ===== 20261117000700_require_full_downpayment.sql =====
-- The owner requires the full down payment (30%) before a booking is confirmed.
-- Confirming with less than the amount due is refused. Safe to run more than once.
create or replace function public.admin_confirm_payment(p_id uuid, p_amount numeric) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare b public.bookings;
begin
  perform public.require_admin();
  perform public.expire_pending_bookings();
  select * into b from public.bookings where id = p_id for update;
  if not found then perform public.raise_app_error('NOT_FOUND', 'Booking not found.'); end if;
  if b.status = 'expired' then
    perform public.raise_app_error('EXPIRED', 'The payment deadline has passed and the dates were released. Ask the customer to send a new request.');
  end if;
  if b.status <> 'awaiting_payment' then
    perform public.raise_app_error('INVALID_STATUS', 'This booking is not waiting for a down payment.');
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000000 then
    perform public.raise_app_error('INVALID_PAYMENT', 'Enter the amount you received.');
  end if;
  if b.downpayment_due is not null and p_amount < b.downpayment_due then
    perform public.raise_app_error('DOWNPAYMENT_SHORT',
      'The required down payment is ₱' || to_char(b.downpayment_due, 'FM999,999,990') || '. Enter at least that amount once the customer has paid it in full.');
  end if;
  update public.bookings
     set status = 'approved', amount_paid = p_amount,
         payment_status = case when total_amount is not null and p_amount >= total_amount then 'paid' else 'partial' end
   where id = b.id returning * into b;
  perform public.log_booking_event(b.id, 'approved', 'awaiting_payment', 'approved', 'Down payment received: ₱' || p_amount);
  return public.admin_booking_json(b);
end $$;
revoke execute on function public.admin_confirm_payment(uuid,numeric) from public, anon;
grant execute on function public.admin_confirm_payment(uuid,numeric) to authenticated;

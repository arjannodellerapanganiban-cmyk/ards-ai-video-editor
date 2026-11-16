-- N&N Rentals UPDATE: security clean-ups + 30% down payment.
-- For a project that already ran setup-all.sql. Paste into Supabase > SQL Editor and click Run. Safe to run again.
-- Generated from supabase/migrations/20261116000500_hardening.sql and 20261116000600_down_payment.sql.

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

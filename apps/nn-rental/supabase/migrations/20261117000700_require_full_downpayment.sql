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

// Supabase Edge Function: notify
// Sends the notifications a booking is owed, once each:
//   * new request      -> owner (email via Resend and/or SMS via Semaphore)
//   * approved, waiting for down payment -> customer gets the amount, deadline and GCash/bank details
//   * receipt sent by the customer -> owner
//   * confirmed / rejected / cancelled -> customer (email if given, and/or SMS)
// It reads the booking with the service role and records every send in
// public.notification_log, so calling it twice never sends twice. Callers only
// pass a booking id; they cannot choose recipients or message text.
//
// Secrets (Supabase Dashboard > Edge Functions > Secrets). Any channel without
// its secrets is reported as "not_configured" and nothing is sent on it.
//   RESEND_API_KEY, NOTIFY_FROM_EMAIL, ADMIN_NOTIFY_EMAIL      (email)
//   SEMAPHORE_API_KEY, SEMAPHORE_SENDER_NAME, ADMIN_NOTIFY_PHONE (SMS, Philippines)
//   SITE_URL (optional, used for links in messages)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const RESEND_URL = env("RESEND_API_URL") || "https://api.resend.com/emails";
const SEMAPHORE_URL = env("SEMAPHORE_API_URL") || "https://api.semaphore.co/api/v4/messages";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function rpc(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn} failed (${res.status}): ${text}`);
  return text ? JSON.parse(text) : null;
}

const peso = (n: unknown) =>
  n == null ? "" : "₱" + Number(n).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fmtDate = (d: string) =>
  new Date(d + "T00:00:00+08:00").toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const toSmsNumber = (p: string) => (p.startsWith("+") ? p.replace(/^\+/, "") : p);

type Msg = { subject: string; text: string; sms: string };

function buildMessage(event: string, audience: string, p: any): Msg {
  const b = p.booking, c = p.customer, s = p.site ?? {};
  const biz = s.business_name || "N&N Car and Motorcycle Rental Services";
  const vehicle = p.vehicle?.name ?? p.requested_vehicle?.name ??
    (b.any_category ? `Any available ${b.any_category}` : "Any available vehicle");
  const dates = `${fmtDate(b.pickup_date)} to ${fmtDate(b.return_date)}`;
  const phone = [s.phone_primary, s.phone_secondary].filter(Boolean).join(" / ");
  const site = env("SITE_URL");

  if (audience === "admin" && event === "payment_proof") {
    const lines = [`Payment receipt sent for ${b.ref}`, `Customer: ${c.full_name} (${c.phone})`,
      `Down payment due: ${peso(b.downpayment_due)}`, b.proof_reference ? `Reference no.: ${b.proof_reference}` : "",
      b.proof_path ? "A receipt screenshot is attached in the dashboard." : "",
      "Check it in the dashboard and tap \"Down payment received\" to confirm the booking.",
      site ? `Open the dashboard: ${site.replace(/\/$/, "")}/admin.html` : ""].filter(Boolean);
    return { subject: `Payment receipt: ${b.ref} — ${c.full_name}`, text: lines.join("\n"),
      sms: `${biz}: ${c.full_name} sent a payment receipt for ${b.ref}${b.proof_reference ? " (ref " + b.proof_reference + ")" : ""}. Check it in the dashboard.`.slice(0, 450) };
  }

  if (event === "awaiting_payment") {
    const deadline = new Date(b.payment_deadline).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const pay = [s.gcash_number ? `GCash: ${s.gcash_number}${s.gcash_name ? " (" + s.gcash_name + ")" : ""}` : "",
      s.bank_account_number ? `${s.bank_name || "Bank"}: ${s.bank_account_number}${s.bank_account_name ? " (" + s.bank_account_name + ")" : ""}` : ""].filter(Boolean);
    const lines = [`Hi ${c.full_name},`, `Your booking ${b.ref} is APPROVED.`, `Vehicle: ${vehicle}`, `Dates: ${dates}`,
      `To confirm it, please pay the down payment of ${peso(b.downpayment_due)} (total ${peso(b.total_amount)}) by ${deadline}.`,
      ...(pay.length ? pay : [phone ? `Call ${phone} for the payment details.` : ""]),
      s.payment_instructions || "",
      `Then send your receipt on our website: "Check your booking" with your reference ${b.ref}.`,
      "If the down payment isn't received in time, the dates are released.", `— ${biz}`].filter(Boolean);
    return { subject: `Approved: please pay the down payment for ${b.ref}`, text: lines.join("\n"),
      sms: `${biz}: Booking ${b.ref} APPROVED. Pay ${peso(b.downpayment_due)} down payment by ${deadline}${pay.length ? " via " + pay[0] : ""}, then send the receipt on our website (Check your booking).`.slice(0, 450) };
  }

  if (audience === "admin") {
    const lines = [
      `New booking request ${b.ref}`,
      `Customer: ${c.full_name} (${c.phone}${c.email ? ", " + c.email : ""})`,
      `Vehicle: ${vehicle}`,
      `Dates: ${dates} (${b.days} day${b.days > 1 ? "s" : ""})`,
      `Pick-up: ${b.pickup_location}`,
      b.message ? `Message: ${b.message}` : "",
      b.total_amount ? `Estimate: ${peso(b.total_amount)}` : "",
      `Approve or reject before ${new Date(b.expires_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })} (Manila).`,
      site ? `Open the dashboard: ${site.replace(/\/$/, "")}/admin.html` : "",
    ].filter(Boolean);
    return {
      subject: `New booking request ${b.ref} — ${c.full_name}`,
      text: lines.join("\n"),
      sms: `${biz}: New request ${b.ref} from ${c.full_name} ${c.phone}. ${vehicle}, ${dates}. Open the admin dashboard to approve or reject.`.slice(0, 450),
    };
  }

  const reason = b.decision_reason ? ` Reason: ${b.decision_reason}.` : "";
  if (event === "approved") {
    const lines = [
      `Hi ${c.full_name},`,
      `Your booking ${b.ref} is CONFIRMED.`,
      `Vehicle: ${vehicle}`, `Dates: ${dates}`, `Pick-up: ${b.pickup_location}`,
      b.total_amount ? `Total: ${peso(b.total_amount)}` : "",
      phone ? `Questions? Call ${phone}.` : "", `— ${biz}`,
    ].filter(Boolean);
    return { subject: `Booking confirmed: ${b.ref}`, text: lines.join("\n"),
      sms: `${biz}: Your booking ${b.ref} is CONFIRMED. ${vehicle}, ${dates}.${b.total_amount ? " Total " + peso(b.total_amount) + "." : ""}${phone ? " Call " + phone : ""}`.slice(0, 450) };
  }
  const word = event === "rejected" ? "could not be accepted" : "was cancelled";
  const lines = [`Hi ${c.full_name},`, `Your booking request ${b.ref} ${word}.${reason}`,
    `Vehicle: ${vehicle}`, `Dates: ${dates}`, phone ? `Please call ${phone} for other options.` : "", `— ${biz}`].filter(Boolean);
  return { subject: `Booking ${b.ref} ${event === "rejected" ? "not accepted" : "cancelled"}`, text: lines.join("\n"),
    sms: `${biz}: Your booking ${b.ref} ${word}.${reason}${phone ? " Call " + phone : ""}`.slice(0, 450) };
}

async function sendEmail(to: string, m: Msg) {
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env("NOTIFY_FROM_EMAIL"), to: [to], subject: m.subject, text: m.text,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6">${esc(m.text).replace(/\n/g, "<br>")}</div>` }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Resend ${res.status}: ${body.slice(0, 300)}`);
  return body.slice(0, 300);
}

async function sendSms(to: string, m: Msg) {
  const form = new URLSearchParams({ apikey: env("SEMAPHORE_API_KEY"), number: toSmsNumber(to), message: m.sms });
  if (env("SEMAPHORE_SENDER_NAME")) form.set("sendername", env("SEMAPHORE_SENDER_NAME"));
  const res = await fetch(SEMAPHORE_URL, { method: "POST", body: form });
  const body = await res.text();
  if (!res.ok || /error/i.test(body.slice(0, 200)) && !/message_id/i.test(body)) throw new Error(`Semaphore ${res.status}: ${body.slice(0, 300)}`);
  return body.slice(0, 300);
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) return json({ error: "Function is missing Supabase settings" }, 500);

  let bookingId = "";
  try { bookingId = String((await req.json())?.booking_id ?? ""); } catch { /* empty */ }
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) return json({ error: "booking_id is required" }, 400);

  const p = await rpc("service_pending_notifications", { p_booking: bookingId });
  if (!p) return json({ error: "Booking not found" }, 404);

  const emailReady = !!(env("RESEND_API_KEY") && env("NOTIFY_FROM_EMAIL"));
  const smsReady = !!env("SEMAPHORE_API_KEY");
  const already = new Set((p.sent ?? []).map((x: any) => `${x.event}|${x.channel}|${x.audience}`));

  type Job = { event: string; audience: string; channel: "email" | "sms"; to: string | null };
  const jobs: Job[] = [
    { event: "submitted", audience: "admin", channel: "email", to: env("ADMIN_NOTIFY_EMAIL") || null },
    { event: "submitted", audience: "admin", channel: "sms", to: env("ADMIN_NOTIFY_PHONE") || null },
  ];
  if (p.booking.proof_submitted_at && p.booking.status === "awaiting_payment") {
    jobs.push({ event: "payment_proof", audience: "admin", channel: "email", to: env("ADMIN_NOTIFY_EMAIL") || null });
    jobs.push({ event: "payment_proof", audience: "admin", channel: "sms", to: env("ADMIN_NOTIFY_PHONE") || null });
  }
  if (["awaiting_payment", "approved", "rejected", "cancelled"].includes(p.booking.status)) {
    jobs.push({ event: p.booking.status, audience: "customer", channel: "email", to: p.customer.email || null });
    jobs.push({ event: p.booking.status, audience: "customer", channel: "sms", to: p.customer.phone || null });
  }

  const result = { sent: [] as string[], failed: [] as string[], not_configured: [] as string[], skipped: [] as string[] };
  for (const j of jobs) {
    const key = `${j.event}|${j.channel}|${j.audience}`;
    if (already.has(key)) { result.skipped.push(key); continue; }
    const ready = j.channel === "email" ? emailReady : smsReady;
    if (!ready || !j.to) { result.not_configured.push(key); continue; }
    const msg = buildMessage(j.event, j.audience, p);
    try {
      const detail = j.channel === "email" ? await sendEmail(j.to, msg) : await sendSms(j.to, msg);
      await rpc("service_log_notification", { p_booking: bookingId, p_event: j.event, p_channel: j.channel, p_audience: j.audience, p_recipient: j.to, p_status: "sent", p_detail: detail });
      result.sent.push(key);
    } catch (e) {
      await rpc("service_log_notification", { p_booking: bookingId, p_event: j.event, p_channel: j.channel, p_audience: j.audience, p_recipient: j.to, p_status: "failed", p_detail: String(e) });
      result.failed.push(key);
    }
  }
  return json(result);
}

const serve = (req: Request) => handle(req).catch((e) => json({ error: String(e?.message ?? e) }, 500));
// Supabase runs Deno.serve(handler); PORT is only used for local testing.
if (import.meta.main) env("PORT") ? Deno.serve({ port: Number(env("PORT")) }, serve) : Deno.serve(serve);

# N&N Car and Motorcycle Rental Services: booking website

A single-page rental website with a booking request form and a private admin dashboard for the owner. The backend runs on Supabase.

- `public/index.html` is the customer website: hero, vehicles with live availability, a quick booking request form, booking status check, and contact details.
- `public/admin.html` is the owner dashboard. From there the owner can:
  - approve, reject, cancel or complete bookings
  - track payments
  - see a calendar of bookings
  - manage vehicles (photos, prices, availability)
  - view customers
  - edit the business settings
- `supabase/migrations/` holds the database: tables, Row Level Security, booking rules and double-booking protection.
- `supabase/functions/notify/` is an Edge Function that sends email (Resend) and/or SMS (Semaphore) notifications.

The site is plain HTML, CSS and JavaScript with no build step, so it can be deployed to any static host.

## How bookings work

| Step | What happens |
|---|---|
| Customer sends a request | Saved as **Pending** with a reference number like `NN-261120-AB3CD`. Nothing is confirmed yet. |
| Owner approves | The owner assigns a vehicle (any vehicle for "Any available" requests). The database refuses the approval if that vehicle already has an approved booking on overlapping dates. |
| Owner rejects / cancels | The dates become free again. The reason is shown to the customer when they check their status. |
| Nobody decides | The request **expires** 48 hours after it was sent, or at 12:00 noon (Manila time) on the pick-up day if that comes first. The owner always gets at least 3 hours. Expired requests cannot be approved. |

Rules:
- **Dates are inclusive.** A booking from Nov 20 to Nov 22 blocks the vehicle on the 20th, 21st and 22nd.
- **Days charged** = return date − pick-up date, with a minimum of 1 day.
- **Pending requests don't block a vehicle.** Several customers can request the same dates, but only one of those requests can be approved.
- **Vehicles already approved for the chosen dates are greyed out** on the website, and the database rejects any attempt to book them anyway.
- **Double-booking protection** is a PostgreSQL exclusion constraint, so it holds even when two admins approve at the same moment. Approvals for the same vehicle are also queued with a row lock.
- **All "today" checks use the Asia/Manila timezone.**
- **Abuse limits:** at most 3 pending requests per phone number, at most 3 requests per phone number in 10 minutes, plus a hidden spam-trap field.

## Down payment (30%, GCash or bank transfer)

| Step | What happens |
|---|---|
| Owner approves | Status becomes **Awaiting payment**. The dates are **held** for this customer, and the down payment is calculated: 30% of the total. For a vehicle without a daily rate, the owner types the total when approving. |
| Customer pays | Under "Check your booking", the customer sees the amount, the deadline (**12 hours**) and the GCash and bank details. They send the GCash/bank reference number and/or a receipt screenshot. |
| Owner confirms | In the booking, the owner taps **View receipt**, then **Down payment received: confirm booking**. Status becomes **Approved**, and the amount is recorded as paid. |
| Not paid in time | The hold expires, the status becomes **Expired** and the dates are released for other customers. |

- **Settings:** the percentage, the hours, the GCash/bank details and the refund policy are all in **Admin → Settings**. Setting the percentage to 0% confirms bookings straight away.
- **Who sees the payment details:** only customers whose booking is awaiting payment, never every visitor.
- **Receipt privacy:** receipts go to a private storage folder that only admins can view. A customer can only upload into their own booking's folder while it's awaiting payment, at most 3 files.
- **Existing projects:** a project that already ran `setup-all.sql` should run `supabase/update-down-payment.sql` once. It's safe to run again.

## Security

- **No direct table access for visitors.** Row Level Security is on for every table, and website visitors (the `anon` key) cannot read or write any table directly. The website only calls these functions:
  - `get_site`
  - `get_fleet`
  - `submit_booking`
  - `check_booking` (needs both the reference number and the phone number)
- **Admin functions are locked to admins.** Every `admin_*` function checks that the signed-in user is listed in `public.admins`.
- **Photo uploads are admin-only.** Only admins can upload to or delete from the `vehicle-photos` storage bucket.
- **The service-role key never reaches the browser.** Only the Edge Function uses it, and Supabase gives it to the function automatically. `public/js/config.js` contains just the public anon key.

---

## Setup (about 30 minutes)

### 1. Create the Supabase project
1. Go to [supabase.com](https://supabase.com) and create a new project. Choose the **Southeast Asia (Singapore)** region so the site is fast in the Philippines.
2. Go to **Database → Extensions** and enable **pg_cron**. It runs the expiry job every 15 minutes. Without it, requests still expire whenever the site or dashboard is used.

### 2. Create the database
**Option A: SQL editor (no tools needed).** Open **SQL Editor** in the Supabase dashboard. Paste the whole of `supabase/setup-all.sql` and click **Run**. It's safe to run again. It contains these files, in this order:
1. `20261116000100_schema.sql`
2. `20261116000200_storage.sql`
3. `20261116000300_expiry_job.sql`
4. `20261116000400_seed_fleet.sql` loads the 15 units from the N&N poster. It only runs when there are no vehicles yet.

**Option B: Supabase CLI.** Run these from this folder:
```bash
npx supabase login
```
```bash
npx supabase link --project-ref YOUR-PROJECT-REF
```
```bash
npx supabase db push
```

### 3. Create the owner's login
1. Go to **Authentication → Sign In / Providers**. Turn **off** "Allow new users to sign up", so nobody else can create an account.
2. Go to **Authentication → Users → Add user → Create new user**. Enter the owner's email and a strong password, and tick **Auto confirm user**.
3. In **SQL Editor**, run this to make that user an admin:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'OWNER-EMAIL@example.com';
   ```
   Repeat for each extra admin, for example Arlene's account.
4. Go to **Authentication → URL Configuration**:
   - Set **Site URL** to your website address, for example `https://nn-rentals.netlify.app`.
   - Add `https://nn-rentals.netlify.app/admin.html` under **Redirect URLs**, so "Forgot password?" emails work.

### 4. Connect the website
Open **Project Settings → API** and copy the **Project URL** and the **anon public** key into `public/js/config.js`:
```js
window.APP_CONFIG = {
  supabaseUrl: 'https://abcdxyz.supabase.co',
  supabaseAnonKey: 'eyJhbGciOi...',
  theme: 'brand'   // 'brand' = N&N red/black/white, 'green' = green and white
};
```
Never paste the `service_role` key here.

### 5. Notifications (optional but recommended)
Deploy the function:
```bash
npx supabase functions deploy notify
```

Then set the secrets for the channels you want. A channel with no secrets is simply skipped. The dashboard then tells the owner to call or text the customer instead, and never claims a message was sent.

**Email via [Resend](https://resend.com)**
1. Create an account and verify your sending domain.
2. Create an API key.
3. Set the secrets:
```bash
npx supabase secrets set RESEND_API_KEY=re_xxx NOTIFY_FROM_EMAIL="N&N Rentals <bookings@yourdomain.com>" ADMIN_NOTIFY_EMAIL=owner@example.com
```

**SMS via [Semaphore](https://semaphore.co)** (a Philippine SMS gateway)
1. Create an account and buy credits.
2. Register a sender name.
3. Set the secrets:
```bash
npx supabase secrets set SEMAPHORE_API_KEY=xxx SEMAPHORE_SENDER_NAME=NNRENTALS ADMIN_NOTIFY_PHONE=09165065410
```

**Optional: links in the owner's messages**
```bash
npx supabase secrets set SITE_URL=https://nn-rentals.netlify.app
```

What gets sent, once each:
- **New request:** email and/or SMS to the owner.
- **Approved, rejected or cancelled:** SMS to the customer's mobile number, plus email if the customer gave one.

Every attempt is listed under "Notifications sent" on the booking's page in the dashboard.

### 6. Put the website online
Upload the **`public/` folder** to any static host:
- **Netlify:** drag and drop `public/` at app.netlify.com/drop. This is the easiest.
- **Vercel / Cloudflare Pages:** create a project with `public` as the output folder and no build command.
- **Your own hosting:** upload the contents of `public/` with FTP.

Then add the final website address to Supabase as described in step 3.4.

### 7. First steps for the owner
1. Open `https://your-site/admin.html` and sign in.
2. Go to **Vehicles**. The 15 units from the N&N poster are already there, with photos taken from the poster. For each one:
   - **Edit** it to enter the daily rate. Until a rate is set, the website shows "Ask for rate".
   - Check the seats. They are each model's standard capacity, so confirm them.
   - Replace the photo with a real one when you have it. Uploads are resized automatically.
   - Use **+ Add vehicle** for anything new.
3. Go to **Settings** and:
   - paste the Facebook page link
   - check the phone numbers and location
   - optionally add a Google Maps link and a wide hero photo
   - fill in the **GCash name and number** and/or the **bank details** for down payments, and the **refund policy** if you have one
4. Send yourself a test booking from the website, then approve it in the dashboard.

## Day-to-day use (owner)
- **Dashboard:** shows what needs a decision. Tap a request, choose the vehicle, then **Approve** or **Reject**.
- **Bookings:** filter by status or payment, or search by name, phone, reference or vehicle.
- **Payment:** inside an approved booking, set Unpaid, Partially paid, Paid or Refunded, plus the amount received. The balance is calculated for you.
- **Total price:** you can type it yourself under Payment. Use this for vehicles without a daily rate, or for a negotiated price.
- **Calendar:** two weeks at a time, one row per vehicle.
- **Vehicles:**
  - Switch a vehicle **off** while it's in maintenance. Customers then can't book it.
  - Vehicles with past bookings are archived instead of deleted, so your history stays intact.

---

## Local testing (for developers)
You need PostgreSQL 15 or newer, Node 18 or newer, Deno 2 and Playwright with Chromium.

`tests/local-supabase/server.mjs` is a small stand-in for the parts of the Supabase API this app uses. It runs on top of a real PostgreSQL database that has the real migrations applied. It is for testing only.

Install dependencies:
```bash
npm install
```

Database tests (security, validation, overlap protection, simultaneous approvals, expiry):
```bash
PGHOST=/tmp PGPORT=5432 npm run test:db
```

Start the local stack:
```bash
PGHOST=/tmp PGPORT=5432 npm run local
```
- Website: http://localhost:8080
- Admin: http://localhost:8080/admin.html (sign in with `owner@local.test` / `local-pass-123`)

Full browser test of the customer-to-admin workflow:
```bash
npm run test:e2e
```

Notification logic test, using a fake email/SMS provider:
```bash
npm run test:notify
```

## Known limitations
- **Real Supabase and real providers are untested.** All the tests ran against local PostgreSQL 16 and the local stand-in API. The first deployment to a real Supabase project should be followed by the test booking in step 7.
- **Notifications have not been sent through the real Resend or Semaphore services.** Their request formats follow the providers' documentation, and were only checked against a local fake provider. After adding the keys, submit a test booking and check the "Notifications sent" list.
- **Password reset emails** use Supabase's built-in email by default, which has a low hourly limit. For reliable delivery, add custom SMTP in **Authentication → Emails**.
- **Hours are not tracked.** There are no pick-up or return times and no deposits.

# Vita Nostra: Supply Chain Management Dashboard

An interactive supply chain app for Vita Nostra's Shopify stores (Maison Vance, Lily Rose, Blanc Project).
Its structure follows the **Vita Nostra Supply Chain SOP and Templates** workbook: the Quote Follow-up, Out of Stock, Listing Change SOP, and Supplier Photo Workflow tabs.

> **Demo data:** The app starts with example records. Each one is prefixed `[DEMO]`, carries a **DEMO** badge, and is flagged `is_demo` in the database.
> None of it is real Vita Nostra business data. Admins can archive all demo records under **Users & access**.

## Modules
| Module | What it tracks | SOP rules enforced by the server |
|---|---|---|
| Overview | 8 KPI cards, average turnaround times, COGS chart against the 30% line, pipeline and shipment charts, "needs attention" list, recent activity, date filter (today / yesterday / 7d / 30d / this month / custom) | — |
| Supplier Quotations | supplier, product/SKU/variant, store, order #, cost, price, discount, **COGS %**, status, follow-up, dates | Approval is blocked if COGS > **30%** after discount or if product details are not confirmed. Only managers and admins can approve or reject. The minimum selling price needed to hit 30% is shown. |
| Out of Stock | product, SKU, store, supplier, reason, availability, customer-support action, 6-step SOP checklist with the time each step was ticked, resolution | The case closes when the outcome is known and the listing is verified |
| Shopify Listings | product, store, change type, required changes, status, assignee, completion date | Cannot be marked Completed until all 9 pre-publish checklist items are ticked |
| Supplier Photo QC | product, supplier, request date, photo received, evidence checklist, material / appearance / logo checks, approval | Approval requires photos received, material and appearance matching the listing, and "No logo" |
| Shipments | order #, store, order date, fulfillment, tracking, **delay** (measured from the expected delivery date), supplier follow-up, resolution | — |
| Tasks | description, owner, priority, deadline, status, notes, overdue flag | — |
| Activity log | user, action, record, previous and new values, timestamp; filterable and exportable | Append-only: database triggers block UPDATE and DELETE |
| SOP playbook | operating rules and copy-ready message templates from the workbook | — |

Each module supports search, filters, sortable columns, quick-filter chips, a date range filter, inline status changes, an edit drawer with per-record **History**, an archive view, CSV/XLSX **import** (with a dry-run preview and per-row errors), CSV/XLSX **export**, and downloadable import templates. **Export workbook** (in the sidebar) downloads every module plus the activity log as one `.xlsx` file.

## Dates, audit and permissions
- Every record has `created_at`, `updated_at`, `created_by` and `updated_by`. The server sets all of them; client-supplied values are ignored. They are stored in UTC (ISO-8601) and shown in the viewer's local timezone.
- **Business dates** (requested, received, approved/rejected, fulfilled, shipped, delivered, resolved, completed) are filled in automatically when the status reaches that step. Once set they are **locked**: a later status change never overwrites them. An admin can correct a date, and the correction is logged as its own `correct_date` event with the old and new value.
- **Calculated values:** quote turnaround, approval turnaround, fulfillment time, shipping duration, issue resolution time, delay, elapsed days, and COGS %.
- **Roles:** `viewer` (read only) · `editor` (add, edit, import) · `manager` (+ approve or reject quotes and photos) · `admin` (+ archive/restore, date corrections, users). Records are never hard-deleted. Archiving keeps them available and restorable.

## Running it
Requires Node.js 22.5 or newer (it uses the built-in `node:sqlite`).

```bash
npm install
npm run build
npm start            # http://localhost:3001
```
For development, `npm run dev` runs the API on :3001 and Vite on :5173. To run the tests: `npm test`.

Demo logins: `admin`, `manager`, `editor`, `viewer`, all with password `demo1234`. Set `DEMO_PASSWORD` to change it. **Before using real data:** create real accounts, deactivate the demo accounts, and archive the demo records.

Environment variables: `PORT`, `DB_PATH` (default `./data/scm.db`), `DEMO_PASSWORD`, `SEED_DEMO=false` (start with no demo data), `NODE_ENV=production` (secure cookies, which require HTTPS; set `INSECURE_COOKIE=true` to allow plain HTTP).

## Hosting
This is a Node server with a SQLite file. It needs a host with a persistent disk, such as Render, Railway, Fly.io, or a small VPS. Purely static hosts (Netlify or Vercel without a server) cannot keep the database. Back up `data/scm.db` regularly.

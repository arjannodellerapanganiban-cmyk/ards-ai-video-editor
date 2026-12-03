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

## Size chart monitor
Sidebar → **Size charts**. It checks every product in the three storefronts (Maison Vance, Lily Rose, Blanc Project). It is **read-only**: it never writes to Shopify, needs no Shopify login, and uses only public pages:
- `https://<store>/products.json?limit=250&page=N`: titles, URLs, tags, product types, variants and sizes, SKUs.
- `https://<store>/products/<handle>`: the size guide the shopper actually sees. Three sources are recognised: the theme size guide, the Size Charts Relentless app, and tables inside the product description.

| Screen | What it shows |
|---|---|
| Overview | Per store: products, share with a size chart, supplier charts linked, and actions to do. Also recommendations per store and the size chart **templates** in use (one template usually serves many products). |
| Products | Every product with title, URL, category, sizes sold, chart source, supplier chart, **recommendation** and main issue. Filters, search and Excel export are available. Click a row to see the charts found, a size-by-size comparison with the supplier chart, and suggested values. |
| Supplier charts | Upload supplier charts from the Excel template, or type them in. Each chart records what was measured (body, garment, or garment laid flat). Link charts to products by product URL, handle or SKU. Every edit creates a new version in the activity log. |
| Rules | Tolerance (default ±2 cm), which chart counts when a page shows several (default: theme), automatic sync interval, and **ease** per category, which is how much bigger the garment is than the body. Managers and admins can edit them. |

**Recommendations**, most urgent first:
- **Add size chart**: none on the page.
- **Remove duplicate chart**: two charts disagree.
- **Adjust chart**: supplier values differ by more than the tolerance.
- **Fix size rows**: sizes sold are missing from the chart.
- **Show cm**: the chart is in inches only.
- **Add size conversion**: US sizes are sold against an EU chart.
- **Review**
- **Request supplier chart**
- **No change**

Lighting, home items and bags are ignored.

Categories come from the stores' own tag codes, for example `VDMIDI` is a women's midi dress and `HPDENIM` is men's jeans. The product type field is often empty, so it is not used. Inch charts are converted to cm before comparing.

**Approving** a recommendation creates a task in Shopify Listings (change type *Size chart*) with the issues and suggested values, for the team to make by hand. Dismissing needs a reason. Both are logged.

**Sync:** managers click **Sync now** (new or changed products) or **Full re-scan** (every page, about 10 minutes, at about one request per second per store). While the app runs, it also re-scans automatically, once a day by default. Set `SC_AUTO_SYNC=false` to switch this off.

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

Environment variables: `PORT`, `DB_PATH` (default `./data/scm.db`), `DEMO_PASSWORD`, `SEED_DEMO=false` (start with no demo data), `SECURE_COOKIE=true` (set this when serving over HTTPS), `SC_AUTO_SYNC=false` (no automatic storefront sync).

## Hosting
This is a Node server with a SQLite file. It needs a host with a persistent disk, such as Render, Railway, Fly.io, or a small VPS. Purely static hosts (Netlify or Vercel without a server) cannot keep the database. Back up `data/scm.db` regularly.

# Sari-Sari POS

A mobile-first, **offline-first** Point of Sale and inventory Progressive Web App (PWA) for small sari-sari stores in the Philippines. This is the pilot of a future multi-tenant SaaS: every business record carries a `business_id`, and every record carries the metadata a future cloud sync needs.

> **Status: Phase 1 (foundation).** App shell, PWA/offline support, local database and schema, navigation, placeholder screens, first-run store setup. Selling, inventory management, reports and sign-in come in later phases.

## Tech stack

| Concern | Choice |
| --- | --- |
| UI | React 19 + TypeScript, React Router |
| Build | Vite |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`) |
| Local database | Dexie.js over IndexedDB (`dexie-react-hooks` for live queries) |
| Offline / install | `vite-plugin-pwa` (Workbox service worker + web manifest) |
| Tests | Vitest + `fake-indexeddb` |
| Charts | Recharts (added in the reporting phase) |
| Cloud | Supabase (future phase; not yet a dependency) |

## Getting started

Requirements: Node.js 20.19+ or 22.12+ and npm.

```bash
npm install
```

```bash
npm run dev
```

The dev server runs at http://localhost:5173. The service worker is **disabled in dev** so code changes are never served from a stale cache. To test offline and install behaviour, use a production build:

```bash
npm run build
```

```bash
npm run preview
```

The preview runs at http://localhost:4173.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check, then build to `dist/` (with service worker and manifest) |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Type-check only |
| `npm test` | Run the unit and database tests once |
| `npm run test:watch` | Run tests in watch mode |

## Testing

### Automated

```bash
npm test
```

Covers money parsing/formatting (integer centavos, no float drift), UUIDv7 ids, role permissions, PIN hashing, schema initialisation, persistence across close/reopen, duplicate-record protection, atomic store setup, tenant isolation, backup export and the dashboard summary.

### Manual checks (Chrome or Edge recommended)

1. `npm run build && npm run preview`, then open http://localhost:4173.
2. **Navigation:** tap each bottom-nav tab.
3. **Database:** go to **Settings**, fill in the store setup form, and tap *Create store*. The store name appears in the header.
4. **Persistence:** reload the page or close and reopen the browser. The store is still there. (DevTools → Application → IndexedDB → `sari-sari-pos` shows the rows.)
5. **Offline:** DevTools → Network → *Offline* (or turn on airplane mode). The header badge turns to **Offline**. Reload: the app and its data still load.
6. **Install:** use the browser's *Install app* option (desktop: address bar icon; Android Chrome: menu → *Add to Home screen* / *Install app*). Installation needs HTTPS or `localhost`.

To test on a phone, deploy `dist/` to any HTTPS static host, or run `npm run preview -- --host` and open it over your LAN. Over plain HTTP on a LAN IP, service workers and installation are disabled by the browser, so only the layout can be checked that way.

When a new version is deployed, the app shows an **Update** prompt instead of reloading on its own, so a sale in progress is never interrupted.

## Deploying

The app is static files in `dist/` and can go on any HTTPS static host.

**GitHub Pages** (`.github/workflows/deploy.yml`): every push to `main` runs the tests, builds with `BASE_PATH=/<repo-name>/` and publishes to `https://<owner>.github.io/<repo-name>/`. One-time setup: *Settings → Pages → Source: GitHub Actions*. Pages needs a public repository, or a paid GitHub plan for a private one.

**Netlify**: `public/_redirects` and `public/_headers` handle direct links and service-worker caching. Build with the default base path.

## Project structure

```
src/
  auth/          permissions.ts (roles → permissions, assertCan), password.ts (PBKDF2 PIN hashing)
  db/            schema.ts (versioned migrations), db.ts (Dexie class, init), types.ts (entities)
  lib/           money.ts (centavos), id.ts (UUIDv7), validation.ts
  services/      business logic: businessSetup, backup, dashboard, diagnostics, records
  hooks/         DatabaseProvider, useActiveBusiness, useOnlineStatus
  components/    AppLayout, BottomNav, OnlineStatusBadge, UpdatePrompt, StoreSetupForm, ui
  pages/         Dashboard, POS, Inventory, Reports, Settings
  test/setup.ts  fake IndexedDB for tests
public/          icons (favicon.svg is the source; PNGs are rendered from it)
```

UI components never write to the database directly: they call functions in `services/`, which validate input and (from Phase 2) check the signed-in user's permissions.

## Data model

Database `sari-sari-pos`, schema **v1**. Tables: `businesses`, `users`, `categories`, `products`, `sales`, `sale_items`, `inventory_movements`, `expenses`, `cash_sessions`, `settings`, plus `device_meta` (device-level data such as which business is active on this device; not synced).

**Conventions:**

- **IDs** are UUIDv7, generated on the device. They are globally unique, so records from many devices can merge into one cloud database, and time-ordered. The id doubles as the idempotency key: writing the same record twice fails instead of creating a duplicate.
- **Tenant isolation:** every business-owned table has `business_id`, and its indexes begin with it (e.g. `[business_id+created_at]`). Unique constraints are per business (e.g. `&[business_id+receipt_no]`).
- **Sync metadata** on every record: `created_at`, `updated_at`, `deleted_at` (soft delete / tombstone), `sync_status` (`pending` | `synced` | `error`), `version` (incremented per local change, for conflict detection) and `synced_at`.
- **Money** is stored as **integer centavos** (`₱12.50` → `1250`). User input is parsed with string/BigInt arithmetic (`parsePeso`) and displayed with `formatPeso`. Floating-point maths is never applied to money.
- **Stock** is a ledger: `inventory_movements` is the source of truth, and `products.stock_quantity` is a cache updated in the same transaction.
- **Sales snapshot** product name, price and cost into `sale_items`, so later price changes don't rewrite history.

### Migrations

Schema versions live in `src/db/schema.ts` (`MIGRATIONS`). To change the schema, **append** a new version (never edit a shipped one), put any data transformation in its `upgrade` function, and add a test. Dexie upgrades each device the first time it opens the new version.

### Backup

`exportBusinessBackup` (owner-only) exports one business's records as versioned JSON, including the schema version, and leaves out PIN hashes. The UI for exporting and restoring backups arrives with sign-in in Phase 2. Until cloud sync exists, the device is the only copy of the data, so regular exports matter.

## Security notes

- Authorization is enforced in the service layer (`assertCan`, `assertSameBusiness`), not only by hiding buttons. Cashiers cannot edit prices, manage users, view profit reports or export backups.
- PINs are hashed with PBKDF2-SHA256 (600,000 iterations, random salt) and never stored in plain text.
- **Never put Supabase service-role/secret keys in frontend code or `.env` files bundled by Vite** (any `VITE_*` variable is public). When Supabase is added, only the anon key goes in the client, and Row Level Security policies keyed on `business_id` enforce access.
- Local data is not encrypted at rest. Anyone with access to the unlocked device and browser DevTools can read IndexedDB. See *Known limitations*.

## Known limitations (Phase 1)

- No sign-in or session yet. The store setup form creates the owner account, but nothing asks for the PIN until Phase 2.
- POS, Inventory and Reports are placeholders.
- One business per device (setup refuses a second store). The schema already supports many.
- No cloud sync. Data lives only on this device until sync or backup export is built.
- Persistent storage is requested, but browsers only reliably grant it to installed apps. Uninstalled browser tabs can have data evicted under storage pressure.
- `npm audit` reports moderate advisories in `glob`/`minimatch`, pulled in by `workbox-build` at build time only. They are not shipped to the browser.

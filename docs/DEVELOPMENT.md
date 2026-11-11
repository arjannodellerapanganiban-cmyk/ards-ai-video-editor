# Development guide

## Prerequisites

| Tool       | Version | Notes                                                 |
| ---------- | ------- | ----------------------------------------------------- |
| Node.js    | ≥ 22.13 | See `.nvmrc`                                          |
| pnpm       | 10.x    | `corepack enable` picks the pinned version            |
| FFmpeg     | ≥ 6.0   | Needs libx264, libass, zimg (HDR tone mapping), xfade |
| PostgreSQL | 16      | Via Docker (`pnpm infra:up`) or a local install       |
| Redis      | 7       | Via Docker or a local install                         |
| Python     | ≥ 3.11  | For `services/transcribe`; `uv` recommended           |

Check FFmpeg has everything the pipeline needs:

```bash
pnpm --filter @ards/worker check:ffmpeg
```

## Setup

```bash
pnpm install
cp .env.example .env
```

Then edit `.env` (it is git-ignored and must never be committed):

- `ADMIN_TOKEN`: generate with `openssl rand -hex 32`. This is the shared sign-in token for the
  dev environment. Keep it private and rotate it by changing the value (all sessions end).
- `POSTGRES_PASSWORD` / `DATABASE_URL`: any local value; keep them consistent.

Start the infrastructure and the apps:

```bash
pnpm infra:up      # Postgres, Redis, RustFS (S3), transcribe — needs Docker
pnpm dev           # web :3000, API :4000, worker
```

The API applies database migrations on start (`pnpm db:migrate` does it manually).
Open http://localhost:3000 and sign in with `ADMIN_TOKEN`.

### How the pieces talk

```
Browser ──► Next.js :3000 ──/api/*──► API :4000 ──► Postgres, storage, Redis queue
                                                         │
                                       Worker ◄──────────┘  (FFmpeg ingest)
```

The browser only talks to the web app; `/api/*` (including uploads) is forwarded to the
API, so the session cookie is first-party and no credentials reach frontend code.

### Storage

- `STORAGE_DRIVER=local` (default) stores files under `STORAGE_LOCAL_DIR` (`./storage`, git-ignored).
- `STORAGE_DRIVER=s3` uses any S3-compatible store (RustFS from `pnpm infra:up`, or a cloud
  bucket later) with `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`.

Layout (one prefix per client):

```
clients/{clientId}/projects/{projectId}/assets/{assetId}/
  original.{mp4|mov|m4v|mkv|webm}   ← exactly as uploaded, read-only
  derived/proxy.mp4                 ← 720p H.264 preview (HDR → SDR)
  derived/poster.jpg
  derived/thumbs.jpg                ← thumbnail sprite (layout stored in the database)
  derived/audio.m4a                 ← extracted audio (if the video has audio)
  derived/waveform.json             ← 20 peaks per second
```

## Testing with real footage

You can test with real iPhone/Android/camera footage **without it leaving this machine**:

1. Copy videos into `samples/` (everything there except its README is git-ignored, and CI
   rejects any committed media file or file over 5 MB).
2. Run `pnpm samples:report`. Each file is probed and run through the full ingest pipeline;
   results go to `storage/samples-report/` (`report.md`, `report.json`, and the generated
   previews, posters, thumbnails, audio and waveforms for inspection).
3. Or upload them through the web app like a real user.

Originals are only ever read; the report and the app both record a SHA-256 so you can
confirm they are unchanged. Nothing is uploaded to any external service.

Useful things to try: portrait and landscape phone clips, iPhone HDR (HEVC, Dolby Vision/HLG)
clips, Android clips with variable frame rate, 4K camera files, screen recordings without
audio, clips longer than 30 minutes (should be rejected), and renamed or damaged files
(should be rejected with a clear message).

## Checks (same as CI)

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test                       # unit + integration (see below)
pnpm build
pnpm --filter @ards/web e2e     # browser test against the running stack
pnpm lint:py && pnpm test:py
pnpm infra:config
./scripts/check-no-large-files.sh
```

Integration tests need real services and read these variables (CI sets them; locally they
are skipped when unset):

| Variable            | Used by                                 |
| ------------------- | --------------------------------------- |
| `TEST_DATABASE_URL` | db, api and worker tests (separate DB!) |
| `TEST_REDIS_URL`    | worker queue round-trip test            |
| `S3_TEST_ENDPOINT`  | S3 storage contract tests (+ keys)      |
| `ADMIN_TOKEN`       | Playwright end-to-end test              |

Load them from `.env` for a local run: `set -a; . ./.env; set +a; pnpm test`.
Set `SKIP_FFMPEG_TESTS=1` to skip tests that run the real FFmpeg binary.

Media tests use synthetic clips generated on the fly that mimic real devices (iPhone HEVC HDR
portrait, Android VFR portrait, camera 1080p, screen recording without audio, VP9 WebM, MKV,
plus damaged/renamed files). See `packages/media/src/testing/fixtures.ts`.

## Conventions

- TypeScript strict mode, ESM, `import type` for types (lint-enforced). Relative imports use
  explicit `.ts` extensions.
- Tests live next to code as `*.test.ts` (Vitest), `apps/web/e2e/*.spec.ts` (Playwright), or
  `services/transcribe/tests` (pytest).
- No `console.*` in app code; use the Fastify/pino logger. Never log secrets.
- New configuration goes into `packages/config` (validated) and `.env.example`.
- Database changes: edit `packages/db/src/schema.ts`, then `pnpm db:generate` and commit the
  generated migration.

## Adding providers

- **Transcription API:** implement `TranscriptionProvider`, register it in
  `services/transcribe/src/ards_transcribe/providers/registry.py`, then set `TRANSCRIBE_PROVIDER`.
- **AI planner:** implement `EditPlanner` in `packages/ai`, wire it into `createPlanner`,
  then add the provider to `AI_PROVIDER` in `packages/config`.

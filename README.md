# ARDS AI Video Editor

An AI-assisted, automated video editing platform for **ARDS Marketing**. Upload raw client
footage and get edits with captions, music, transitions and ARDS branding, exported as
**1080×1920 (9:16)** and **1920×1080 (16:9)** MP4s.

> **Status: Phase 1 complete (upload and ingest).** Clients, projects, resumable video
> uploads, automatic previews, thumbnails, audio extraction and waveforms work end to end.
> AI editing starts in later phases. See [docs/ROADMAP.md](docs/ROADMAP.md).

> **Scope:** this repository contains only the video editor. The ARDS project website is a
> separate project and is not part of, or dependent on, this codebase.

## How it works

```
Upload → Ingest → Analyze → AI plan → Human review → Render (9:16 + 16:9) → Deliver
          ffprobe   Whisper,   Timeline   Browser        FFmpeg
          proxies   silences,  JSON       editor
                    scenes
```

The AI never edits video directly. It produces a validated **Timeline** (JSON edit plan),
which a deterministic FFmpeg render engine turns into video. Read
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for details.

## Repository layout

| Path                  | What it is                                                               |
| --------------------- | ------------------------------------------------------------------------ |
| `apps/web`            | Next.js web app: sign-in, clients, projects, uploads, asset viewer       |
| `apps/api`            | Fastify API: auth, catalog, resumable uploads, file streaming            |
| `apps/worker`         | Ingest worker: previews, thumbnails, audio, waveform (FFmpeg)            |
| `packages/config`     | Validated environment configuration and secret redaction                 |
| `packages/db`         | PostgreSQL schema, migrations, data access (clients → projects → assets) |
| `packages/storage`    | Object storage: local disk or any S3-compatible store                    |
| `packages/media`      | ffprobe/FFmpeg: inspection, validation, derived files                    |
| `packages/jobs`       | Queue definitions shared by API and worker (BullMQ + Redis)              |
| `packages/timeline`   | Timeline schema, export presets, brand kit (placeholder for now)         |
| `packages/ai`         | Pluggable edit planner (rule-based now, Claude later)                    |
| `services/transcribe` | Python speech-to-text service (local Whisper on CPU)                     |
| `infra`               | Docker Compose: Postgres, Redis, S3 storage (RustFS), transcribe         |
| `assets/brand`        | Brand assets (temporary placeholders)                                    |
| `docs`                | Architecture, development guide, roadmap                                 |

## Quick start

Requirements: Node 22.13+, pnpm 10, FFmpeg 6+, PostgreSQL 16 and Redis 7 (or Docker to run
them via `pnpm infra:up`), and Python 3.11+ with [uv](https://docs.astral.sh/uv/) for the
transcription service.

```bash
pnpm install
cp .env.example .env
openssl rand -hex 32          # paste the result into .env as ADMIN_TOKEN=...
pnpm infra:up                 # Postgres, Redis, S3 storage, transcribe (Docker)
pnpm dev                      # web :3000, API :4000 (runs DB migrations), worker
```

Open http://localhost:3000 and sign in with your `ADMIN_TOKEN`.

Run every check that CI runs:

```bash
pnpm check                    # format, lint, typecheck, unit + integration tests
pnpm --filter @ards/web e2e   # browser end-to-end test (needs the stack running)
pnpm lint:py && pnpm test:py
```

Test with your own footage (stays local, never committed): put videos in `samples/` and run
`pnpm samples:report`. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## No paid services required

Everything runs on free, self-hostable software: FFmpeg, local Whisper, Postgres, Redis and
RustFS (S3-compatible storage). Client footage is never sent to an external service. The Claude-powered planner is optional and switched on only when `AI_PROVIDER` and an
API key are configured. Until then a rule-based planner is used.

## Security

Never commit credentials. See [SECURITY.md](SECURITY.md).

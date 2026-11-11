# ARDS AI Video Editor

An AI-assisted, automated video editing platform for **ARDS Marketing**. Upload raw client
footage and get edits with captions, music, transitions and ARDS branding, exported as
**1080×1920 (9:16)** and **1920×1080 (16:9)** MP4s.

> **Status: Phase 0 (foundation).** Repository structure, tooling, CI and local
> infrastructure are in place. Media features start in Phase 1. See
> [docs/ROADMAP.md](docs/ROADMAP.md).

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

| Path                  | What it is                                                       |
| --------------------- | ---------------------------------------------------------------- |
| `apps/web`            | Next.js web app (upload, review editor, brand kit, downloads)    |
| `apps/api`            | Fastify HTTP API                                                 |
| `apps/worker`         | BullMQ job worker that runs FFmpeg pipelines                     |
| `packages/config`     | Validated environment configuration and secret redaction         |
| `packages/timeline`   | Timeline schema, export presets, brand kit (placeholder for now) |
| `packages/ai`         | Pluggable edit planner (rule-based now, Claude later)            |
| `services/transcribe` | Python speech-to-text service (local Whisper on CPU)             |
| `infra`               | Docker Compose: Postgres, Redis, S3 storage (RustFS), transcribe               |
| `assets/brand`        | Brand assets (temporary placeholders)                            |
| `docs`                | Architecture, development guide, roadmap                         |

## Quick start

Requirements: Node 22.13+, pnpm 10, Python 3.11+ with [uv](https://docs.astral.sh/uv/),
FFmpeg 6+, and Docker for the local infrastructure.

```bash
pnpm install
cp .env.example .env
pnpm infra:up          # Postgres, Redis, S3 storage (RustFS), transcribe
pnpm dev               # web :3000, api :4000, worker
```

Run every check that CI runs:

```bash
pnpm check             # format, lint, typecheck, tests
pnpm lint:py && pnpm test:py
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the full guide.

## No paid services required

Everything runs on free, self-hostable software: FFmpeg, local Whisper, Postgres, Redis and
RustFS (S3-compatible storage). The Claude-powered planner is optional and switched on only when `AI_PROVIDER` and an
API key are configured. Until then a rule-based planner is used.

## Security

Never commit credentials. See [SECURITY.md](SECURITY.md).

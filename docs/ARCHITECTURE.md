# Architecture

## Principles

1. **AI decides, code renders.** The AI planner outputs a `Timeline` (see
   `packages/timeline`). A deterministic render engine compiles it to FFmpeg commands.
   Edits stay reviewable, repeatable and testable, and editors can override any AI choice.
2. **One timeline, two formats.** Each timeline renders to both 1080×1920 and 1920×1080.
   Clips carry a horizontal `focusX` used when reframing to 9:16.
3. **Swappable providers.** Transcription (`TranscriptionProvider`) and AI planning
   (`EditPlanner`) are interfaces. Local Whisper and a rule-based planner are the free
   defaults, and paid APIs plug in via configuration.
4. **No paid services required** to develop, test or run the prototype.

## Components

```
            ┌──────────────┐    HTTP     ┌──────────────┐
 Browser ──▶│  apps/web    │────────────▶│  apps/api    │──▶ Postgres (projects, assets, jobs)
            │  Next.js     │             │  Fastify     │──▶ Redis/BullMQ (enqueue)
            └──────────────┘             └──────────────┘──▶ Object storage (uploads, renders)
                                                 │
                                         BullMQ  ▼
                                         ┌──────────────┐  HTTP  ┌─────────────────────┐
                                         │ apps/worker  │──────▶│ services/transcribe │
                                         │ FFmpeg jobs  │       │ faster-whisper (CPU) │
                                         └──────────────┘       └─────────────────────┘
                                                 │
                                                 ▼
                                         packages/ai (EditPlanner)
                                         rule-based │ Claude (Phase 4)
```

| Package / app         | Responsibility                                                            |
| --------------------- | ------------------------------------------------------------------------- |
| `packages/config`     | Zod-validated env config; refuses invalid combos; redacts secrets         |
| `packages/db`         | Drizzle schema + migrations: clients → projects → assets                  |
| `packages/storage`    | Local/S3 object storage, per-client key layout, range reads               |
| `packages/media`      | ffprobe parsing, content validation, preview/poster/thumbs/audio/waveform |
| `packages/jobs`       | BullMQ queue names, job options, producer                                 |
| `packages/timeline`   | Timeline schema, output presets, encoder defaults, brand kit              |
| `packages/ai`         | `EditPlanner` interface, `RuleBasedPlanner`, `createPlanner` factory      |
| `apps/api`            | REST API, session auth, tus uploads, file streaming                       |
| `apps/worker`         | Runs ingest jobs (later: analyze, plan, render)                           |
| `apps/web`            | Next.js UI; forwards `/api/*` to the API (same origin)                    |
| `services/transcribe` | `POST /v1/transcribe` → word-level transcript                             |

Internal TypeScript packages export their source directly (no build step). Apps run them
with `tsx`, and Next.js transpiles them via `transpilePackages`.

## Pipeline

| Stage   | Queue           | Work                                                            |
| ------- | --------------- | --------------------------------------------------------------- |
| Upload  | (API)           | Resumable upload to object storage                              |
| Ingest  | `media-ingest`  | ffprobe metadata, preview proxy, thumbnails, waveform           |
| Analyze | `media-analyze` | Transcription, `silencedetect`, scene detection, loudness       |
| Plan    | `edit-plan`     | `EditPlanner` → Timeline (cuts, captions, music, transitions)   |
| Review  | (web)           | Transcript-based editing, caption fixes, music choice, approval |
| Render  | `media-render`  | Timeline → FFmpeg filtergraph per output preset                 |
| Deliver | (API)           | MP4 (H.264/AAC, faststart), SRT/VTT, thumbnail                  |

## Render engine (Phase 2)

Verified on the dev environment with FFmpeg 6.1.1: `scale`/`crop` reframing, `xfade` and
`acrossfade` transitions, `overlay` logos, `ass` styled captions, `sidechaincompress` music
ducking, and `loudnorm` to −14 LUFS. Encoding is CPU `libx264` (no GPU), at roughly 2×
real time for a 1080×1920 composite on 4 cores.

## Upload and ingest (Phase 1)

```
Browser (tus-js-client, 8 MB chunks, 3 in parallel)
  │  POST /api/v1/uploads         → type + size checked before any bytes are sent
  │  PATCH … (resumable)          → chunks appended to UPLOAD_TMP_DIR
  ▼
API onUploadFinish
  ffprobe the actual bytes → reject (422) if not a valid video / wrong container / too long
  move file → storage `…/original.ext` (read-only, never modified)
  insert asset (status=queued) → enqueue ingest job
  ▼
Worker (BullMQ, 3 attempts, exponential backoff)
  probe + validate + decode check → 720p H.264 proxy (HDR→SDR, CFR ≤ 30 fps)
  → poster → thumbnail sprite → AAC audio → waveform peaks → SHA-256 of original
  → derived files to storage → asset status=ready (progress reported along the way)
```

- **Validation** uses file contents, not names: the container must match the extension
  (MP4/MOV/M4V = ISO-BMFF, MKV/WebM = Matroska), codecs are H.264, HEVC, VP8, VP9 or AV1, and
  duration and size are limited (`MAX_DURATION_SEC`, `MAX_UPLOAD_BYTES`; defaults 30 min, 4 GiB).
- **Phones:** rotation metadata is honoured (portrait stays portrait), iPhone HDR is
  tone-mapped for previews, and variable frame rate becomes constant in the proxy. The device
  make and model are recorded.
- **Failures:** invalid media fails permanently with a readable message. Transient errors are
  retried, and failed assets can be retried from the UI.

## Access control (development)

A single shared `ADMIN_TOKEN` (≥ 32 chars, from the environment only). Users type it once on
the sign-in page and the API answers with a signed, `HttpOnly`, `SameSite=Lax` session cookie
(12 h). The cookie holds an expiry and an HMAC, not the token. Scripts may send
`Authorization: Bearer <token>`. Sign-in is rate-limited, and every `/api` route except
health, meta and auth requires a session. The token never appears in responses, logs or
frontend code. Per-user accounts and roles replace this in Phase 6.

## Brand kit

`PLACEHOLDER_BRAND_KIT` (`packages/timeline/src/brand.ts`) and
`assets/brand/placeholder/` are temporary. Official ARDS logo, colours and fonts replace
them when supplied. Caption size is a ratio of frame height so one style fits both formats.

## Music

Users upload their own licensed tracks (Phase 2/3). No stock-music service is integrated.

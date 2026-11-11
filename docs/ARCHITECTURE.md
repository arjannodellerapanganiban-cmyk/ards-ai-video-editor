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

| Package / app         | Responsibility                                                       |
| --------------------- | -------------------------------------------------------------------- |
| `packages/config`     | Zod-validated env config; refuses invalid combos; redacts secrets    |
| `packages/timeline`   | Timeline schema, output presets, encoder defaults, brand kit         |
| `packages/ai`         | `EditPlanner` interface, `RuleBasedPlanner`, `createPlanner` factory |
| `apps/api`            | REST API (`/health`, `/api/v1/meta` so far)                          |
| `apps/worker`         | Queues `media-ingest`, `media-analyze`, `edit-plan`, `media-render`  |
| `services/transcribe` | `POST /v1/transcribe` → word-level transcript                        |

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

## Brand kit

`PLACEHOLDER_BRAND_KIT` (`packages/timeline/src/brand.ts`) and
`assets/brand/placeholder/` are temporary. Official ARDS logo, colours and fonts replace
them when supplied. Caption size is a ratio of frame height so one style fits both formats.

## Music

Users upload their own licensed tracks (Phase 2/3). No stock-music service is integrated.

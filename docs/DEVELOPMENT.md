# Development guide

## Prerequisites

| Tool    | Version   | Notes                                       |
| ------- | --------- | ------------------------------------------- |
| Node.js | ≥ 22.13   | See `.nvmrc`                                |
| pnpm    | 10.x      | `corepack enable` picks the pinned version  |
| Python  | ≥ 3.11    | For `services/transcribe`; `uv` recommended |
| FFmpeg  | ≥ 6.0     | Needs libx264, libass, xfade, loudnorm      |
| Docker  | Compose 2 | For local Postgres, Redis, RustFS (S3)            |

Check FFmpeg has everything the render engine needs:

```bash
pnpm --filter @ards/worker check:ffmpeg
```

## Setup

```bash
pnpm install
cp .env.example .env            # local placeholders; never commit .env
pnpm infra:up                   # start Postgres, Redis, RustFS (S3), transcribe
(cd services/transcribe && uv venv && uv pip install -e ".[dev]")
```

For real transcription, also install the Whisper extra:
`uv pip install -e ".[dev,whisper]"`. The model downloads on first use.

## Running

```bash
pnpm dev                                   # web :3000, api :4000, worker
pnpm --filter @ards/api dev                # one app only
TRANSCRIBE_PROVIDER=fake services/transcribe/.venv/bin/uvicorn ards_transcribe.main:app --app-dir services/transcribe/src
```

Storage console (RustFS): http://localhost:9001 (credentials from your `.env`).

## Checks (same as CI)

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm lint:py
pnpm test:py
pnpm infra:config
```

Set `SKIP_FFMPEG_TESTS=1` to skip tests that run the real FFmpeg binary.

## Conventions

- TypeScript strict mode, ESM, `import type` for types (lint-enforced).
- Tests live next to code as `*.test.ts` (Vitest) or in `services/transcribe/tests` (pytest).
- No `console.*` in app code; use the Fastify/pino logger.
- New configuration goes into `packages/config` (validated) and `.env.example`.
- Work on feature branches; CI must be green before merging.

## Adding providers

- **Transcription API:** implement `TranscriptionProvider`, register it in
  `services/transcribe/src/ards_transcribe/providers/registry.py`, then set `TRANSCRIBE_PROVIDER`.
- **AI planner:** implement `EditPlanner` in `packages/ai`, wire it into `createPlanner`,
  then add the provider to `AI_PROVIDER` in `packages/config`.

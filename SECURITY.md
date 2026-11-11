# Security and secrets

## Credentials

- **Never commit credentials.** `.env` and `.env.*` are git-ignored; only `.env.example`
  (placeholder values) is tracked.
- Values in `.env.example` and the `docker-compose.yml` fallbacks are **local-only
  placeholders**. Production uses different, generated credentials stored in the hosting
  platform's secret manager.
- `ADMIN_TOKEN` (shared dev access token, ≥ 32 characters) lives only in the environment.
  It is typed on the sign-in page and exchanged for an `HttpOnly`, `SameSite=Lax`, signed
  session cookie. The token is never placed in the cookie, returned by the API, written to
  logs (`redactConfig` and log redaction), or included in frontend code. Rotating it signs
  everyone out.
- `ANTHROPIC_API_KEY` is optional, read only from the environment and handled the same way.
- Only `NEXT_PUBLIC_*` variables reach the browser; never put secrets in them.
- CI uses no repository secrets. The end-to-end job generates a throwaway token per run and
  masks it in the logs.

## Client footage

- Footage is confidential. It is stored only in the configured storage (local disk or your
  own S3 bucket), partitioned per client, and is **never sent to external services**.
  Transcription runs locally (Whisper on CPU).
- Originals are stored read-only and never modified. A SHA-256 is recorded for each.
- Media files (`*.mp4`, `*.mov`, …) are git-ignored, and CI fails if any media file or any
  file over 5 MB is committed (`scripts/check-no-large-files.sh`). Use `samples/` for local
  test footage.

## Network

- Local infrastructure ports and the API bind to `127.0.0.1` only. The browser reaches the
  API through the web app (same origin).
- Uploads are limited by size, type and real-content validation (ffprobe), and media
  commands run without a shell.

If you find a leaked credential, rotate it immediately, then remove it from git history.

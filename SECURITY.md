# Security and secrets

- **Never commit credentials.** `.env` and `.env.*` are git-ignored; only `.env.example`
  (placeholder values) is tracked.
- Values in `.env.example` and the `docker-compose.yml` fallbacks are **local-only
  placeholders**. Production uses different, generated credentials stored in the hosting
  platform's secret manager.
- `ANTHROPIC_API_KEY` is optional and read only from the environment. It is never logged
  (`redactConfig` in `packages/config` masks it), never returned by the API, and never sent
  to the browser. Only `NEXT_PUBLIC_*` variables reach the web app; never put secrets in them.
- Local infrastructure ports bind to `127.0.0.1` only.
- CI runs with read-only repository permissions and uses no secrets.

If you find a leaked credential, rotate it immediately, then remove it from git history.

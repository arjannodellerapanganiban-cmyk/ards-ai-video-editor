# Roadmap

| Phase | Scope                                                                                                | Status  |
| ----- | ---------------------------------------------------------------------------------------------------- | ------- |
| 0     | Monorepo, tooling, CI, Docker Compose, docs, core schemas and interfaces                             | ✅ Done |
| 1     | Upload (resumable) and ingest: ffprobe metadata, proxies, thumbnails; database schema                | Next    |
| 2     | Render engine: Timeline → FFmpeg; cuts, transitions, branding, music upload and ducking; 9:16 + 16:9 | Planned |
| 3     | Analysis: Whisper transcription, silence and scene detection; captions (styled + SRT/VTT)            | Planned |
| 4     | AI planner with Claude (optional, needs an ARDS API key); edit templates                             | Planned |
| 5     | Review editor UI: transcript-based editing, caption editing, approve and render                      | Planned |
| 6     | Hardening: auth, client workspaces, retries, storage lifecycle, production deployment                | Planned |

## Open items

- Official ARDS brand assets (logo, colours, fonts) to replace placeholders.
- ARDS Claude API key, needed before Phase 4. The platform works without it.
- Production hosting, to be decided after the prototype works.

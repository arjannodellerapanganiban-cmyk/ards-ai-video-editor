# ards-transcribe

Speech-to-text service with word-level timestamps, used for captions and AI editing.

- **Default provider:** `whisper-local` (faster-whisper on CPU, free, no API key).
- **Test provider:** `fake` (deterministic; no model download).
- **Adding a paid API later:** implement `TranscriptionProvider` in `src/ards_transcribe/providers/`,
  register it in `registry.py`, then set `TRANSCRIBE_PROVIDER`. The HTTP API stays the same.

## Endpoints

| Method | Path             | Description                                           |
| ------ | ---------------- | ----------------------------------------------------- |
| GET    | `/health`        | Liveness and active provider                          |
| GET    | `/v1/providers`  | Active and available providers                        |
| POST   | `/v1/transcribe` | Multipart `file` (+ optional `language`) → transcript |

## Development

```bash
cd services/transcribe
uv venv && uv pip install -e ".[dev]"          # add ,whisper for real transcription
.venv/bin/pytest && .venv/bin/ruff check . && .venv/bin/mypy
TRANSCRIBE_PROVIDER=fake .venv/bin/uvicorn ards_transcribe.main:app --reload
```

The first real transcription downloads the Whisper model (`WHISPER_MODEL`, default `small`)
into `WHISPER_MODEL_DIR`.

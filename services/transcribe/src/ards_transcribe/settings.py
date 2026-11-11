import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    provider: str
    whisper_model: str
    whisper_compute_type: str
    model_dir: str | None
    max_upload_mb: int

    @classmethod
    def from_env(cls, env: dict[str, str] | None = None) -> "Settings":
        e = dict(os.environ) if env is None else env
        return cls(
            provider=e.get("TRANSCRIBE_PROVIDER", "whisper-local"),
            whisper_model=e.get("WHISPER_MODEL", "small"),
            whisper_compute_type=e.get("WHISPER_COMPUTE_TYPE", "int8"),
            model_dir=e.get("WHISPER_MODEL_DIR") or None,
            max_upload_mb=int(e.get("TRANSCRIBE_MAX_UPLOAD_MB", "2048")),
        )

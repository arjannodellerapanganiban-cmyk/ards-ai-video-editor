import shutil
import tempfile
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from . import __version__
from .models import Transcript
from .providers import ProviderUnavailableError, available_providers, get_provider
from .settings import Settings


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or Settings.from_env()
    app = FastAPI(title="ARDS Transcribe", version=__version__)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "ards-transcribe", "provider": cfg.provider}

    @app.get("/v1/providers")
    def providers() -> dict[str, object]:
        return {"active": cfg.provider, "available": available_providers()}

    @app.post("/v1/transcribe", response_model=Transcript)
    async def transcribe(
        file: Annotated[UploadFile, File(description="Audio or video file")],
        language: Annotated[str | None, Form()] = None,
    ) -> Transcript:
        try:
            provider = get_provider(cfg)
        except ProviderUnavailableError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        suffix = Path(file.filename or "upload").suffix
        limit = cfg.max_upload_mb * 1024 * 1024
        with tempfile.TemporaryDirectory(prefix="ards-transcribe-") as tmp:
            path = Path(tmp) / f"input{suffix}"
            with path.open("wb") as out:
                await run_in_threadpool(shutil.copyfileobj, file.file, out)
            if path.stat().st_size == 0:
                raise HTTPException(status_code=400, detail="Uploaded file is empty")
            if path.stat().st_size > limit:
                raise HTTPException(status_code=413, detail="Uploaded file is too large")
            try:
                return await run_in_threadpool(provider.transcribe, path, language)
            except ProviderUnavailableError as exc:
                raise HTTPException(status_code=503, detail=str(exc)) from exc

    return app

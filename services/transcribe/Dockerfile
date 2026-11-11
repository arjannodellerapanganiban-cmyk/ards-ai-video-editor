# ARDS transcription service: local Whisper on CPU.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    WHISPER_MODEL_DIR=/models

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --uid 10001 app \
 && mkdir -p /models && chown app /models

WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
RUN pip install ".[whisper]"

USER app
EXPOSE 8000
CMD ["uvicorn", "ards_transcribe.main:app", "--host", "0.0.0.0", "--port", "8000"]

from functools import cached_property
from pathlib import Path
from typing import Any

from ..models import Segment, Transcript, Word
from .base import ProviderUnavailableError, TranscriptionProvider


class WhisperLocalProvider(TranscriptionProvider):
    """Free, local CPU transcription with faster-whisper (word timestamps).

    The model is loaded lazily on first use and cached in ``download_root``.
    """

    name = "whisper-local"

    def __init__(self, model: str, compute_type: str, download_root: str | None) -> None:
        self._model_name = model
        self._compute_type = compute_type
        self._download_root = download_root

    @cached_property
    def _model(self) -> Any:
        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:  # pragma: no cover - depends on optional extra
            raise ProviderUnavailableError(
                "faster-whisper is not installed; install with `pip install .[whisper]`"
            ) from exc
        return WhisperModel(
            self._model_name,
            device="cpu",
            compute_type=self._compute_type,
            download_root=self._download_root,
        )

    def transcribe(self, audio_path: Path, language: str | None = None) -> Transcript:
        segments_iter, info = self._model.transcribe(
            str(audio_path), language=language, word_timestamps=True, vad_filter=True
        )
        segments: list[Segment] = []
        words: list[Word] = []
        for seg in segments_iter:
            segments.append(Segment(text=seg.text.strip(), start=seg.start, end=seg.end))
            for w in seg.words or []:
                words.append(
                    Word(text=w.word.strip(), start=w.start, end=w.end, probability=w.probability)
                )
        return Transcript(
            provider=self.name,
            language=info.language,
            duration=info.duration,
            segments=segments,
            words=words,
        )

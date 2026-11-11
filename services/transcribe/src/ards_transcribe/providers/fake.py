from pathlib import Path

from ..models import Segment, Transcript, Word
from .base import TranscriptionProvider


class FakeProvider(TranscriptionProvider):
    """Deterministic provider for tests and offline UI development."""

    name = "fake"

    def transcribe(self, audio_path: Path, language: str | None = None) -> Transcript:
        words = [
            Word(text="Welcome", start=0.0, end=0.4, probability=0.99),
            Word(text="to", start=0.4, end=0.55, probability=0.99),
            Word(text="ARDS", start=0.55, end=1.0, probability=0.98),
            Word(text="Marketing.", start=1.0, end=1.6, probability=0.97),
        ]
        return Transcript(
            provider=self.name,
            language=language or "en",
            duration=1.6,
            segments=[Segment(text="Welcome to ARDS Marketing.", start=0.0, end=1.6)],
            words=words,
        )

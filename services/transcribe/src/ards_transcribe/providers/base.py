from abc import ABC, abstractmethod
from pathlib import Path

from ..models import Transcript


class ProviderUnavailableError(RuntimeError):
    """The provider's dependencies or credentials are not configured."""


class TranscriptionProvider(ABC):
    """Interface every speech-to-text backend implements.

    To add a paid API later, subclass this, register it in ``registry.py`` and
    select it with ``TRANSCRIBE_PROVIDER``. Callers never change.
    """

    name: str

    @abstractmethod
    def transcribe(self, audio_path: Path, language: str | None = None) -> Transcript: ...

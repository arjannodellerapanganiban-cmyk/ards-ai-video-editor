from collections.abc import Callable

from ..settings import Settings
from .base import ProviderUnavailableError, TranscriptionProvider
from .fake import FakeProvider
from .whisper_local import WhisperLocalProvider

_FACTORIES: dict[str, Callable[[Settings], TranscriptionProvider]] = {
    "fake": lambda _s: FakeProvider(),
    "whisper-local": lambda s: WhisperLocalProvider(
        model=s.whisper_model,
        compute_type=s.whisper_compute_type,
        download_root=s.model_dir,
    ),
    # Future paid APIs register here, e.g. "deepgram", "assemblyai", "openai".
}


def available_providers() -> list[str]:
    return sorted(_FACTORIES)


def get_provider(settings: Settings) -> TranscriptionProvider:
    factory = _FACTORIES.get(settings.provider)
    if factory is None:
        raise ProviderUnavailableError(
            f"Unknown TRANSCRIBE_PROVIDER '{settings.provider}'. "
            f"Available: {', '.join(available_providers())}"
        )
    return factory(settings)

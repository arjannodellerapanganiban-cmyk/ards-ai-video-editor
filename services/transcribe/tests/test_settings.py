from ards_transcribe.settings import Settings


def test_defaults_to_local_whisper_on_cpu() -> None:
    s = Settings.from_env({})
    assert s.provider == "whisper-local"
    assert s.whisper_compute_type == "int8"
    assert s.model_dir is None

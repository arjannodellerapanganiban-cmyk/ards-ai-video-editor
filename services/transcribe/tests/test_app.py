from fastapi.testclient import TestClient

from ards_transcribe.app import create_app
from ards_transcribe.settings import Settings


def make_client(provider: str = "fake") -> TestClient:
    settings = Settings.from_env({"TRANSCRIBE_PROVIDER": provider})
    return TestClient(create_app(settings))


def test_health() -> None:
    res = make_client().get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "service": "ards-transcribe", "provider": "fake"}


def test_lists_providers() -> None:
    body = make_client().get("/v1/providers").json()
    assert body["active"] == "fake"
    assert "whisper-local" in body["available"]


def test_transcribe_returns_word_timings() -> None:
    res = make_client().post(
        "/v1/transcribe", files={"file": ("clip.wav", b"RIFF....", "audio/wav")}
    )
    assert res.status_code == 200
    body = res.json()
    assert body["provider"] == "fake"
    assert [w["text"] for w in body["words"]][:3] == ["Welcome", "to", "ARDS"]
    assert all(w["end"] >= w["start"] for w in body["words"])


def test_rejects_empty_upload() -> None:
    res = make_client().post("/v1/transcribe", files={"file": ("x.wav", b"", "audio/wav")})
    assert res.status_code == 400


def test_unknown_provider_returns_503() -> None:
    res = make_client("does-not-exist").post(
        "/v1/transcribe", files={"file": ("x.wav", b"data", "audio/wav")}
    )
    assert res.status_code == 503
    assert "Unknown TRANSCRIBE_PROVIDER" in res.json()["detail"]

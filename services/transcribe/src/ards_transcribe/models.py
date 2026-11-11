from pydantic import BaseModel, Field


class Word(BaseModel):
    text: str
    start: float = Field(ge=0)
    end: float = Field(ge=0)
    probability: float | None = Field(default=None, ge=0, le=1)


class Segment(BaseModel):
    text: str
    start: float = Field(ge=0)
    end: float = Field(ge=0)


class Transcript(BaseModel):
    """Provider-independent transcript with word-level timings (seconds)."""

    provider: str
    language: str | None
    duration: float = Field(ge=0)
    segments: list[Segment]
    words: list[Word]

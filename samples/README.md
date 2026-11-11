# Local test footage (never committed)

Drop raw test videos here (MP4, MOV, M4V, MKV, WebM), e.g. iPhone and Android clips,
portrait and landscape, different lengths and resolutions.

- Everything in this folder except this README is **git-ignored**, and CI rejects any
  committed media file or file over 5 MB.
- Files here are only read, never modified, and are never sent to any external service.
- Run `pnpm samples:report` to probe every file and run the full ingest pipeline locally
  (preview, poster, thumbnails, audio, waveform). Outputs go to `storage/samples-report/`,
  which is also git-ignored.

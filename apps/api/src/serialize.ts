import type { Asset } from "@ards/db";

export type AssetFileKind = "original" | "proxy" | "poster" | "thumbs" | "audio" | "waveform";

/** Public asset representation: storage keys stay internal; files are exposed as URLs. */
export function serializeAsset(a: Asset) {
  const file = (kind: AssetFileKind, present: unknown) =>
    present ? `/api/v1/assets/${a.id}/files/${kind}` : null;
  return {
    id: a.id,
    clientId: a.clientId,
    projectId: a.projectId,
    originalFilename: a.originalFilename,
    sizeBytes: a.sizeBytes,
    sha256: a.sha256,
    status: a.status,
    progress: a.progress,
    errorMessage: a.errorMessage,
    attempts: a.attempts,
    media: a.durationSec
      ? {
          container: a.container,
          durationSec: a.durationSec,
          width: a.width,
          height: a.height,
          fps: a.fps,
          rotation: a.rotation,
          orientation: a.orientation,
          videoCodec: a.videoCodec,
          audioCodec: a.audioCodec,
          hasAudio: a.hasAudio,
          isHdr: a.isHdr,
          device:
            a.deviceMake || a.deviceModel ? { make: a.deviceMake, model: a.deviceModel } : null,
        }
      : null,
    thumbs: a.thumbs,
    files: {
      original: file("original", true),
      proxy: file("proxy", a.proxyKey),
      poster: file("poster", a.posterKey),
      thumbs: file("thumbs", a.thumbsKey),
      audio: file("audio", a.audioKey),
      waveform: file("waveform", a.waveformKey),
    },
    createdAt: a.createdAt,
    readyAt: a.readyAt,
  };
}

/** Removes path components and control characters; keeps names human-readable. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "";
  const clean = [...base]
    .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) !== 0x7f) // drop control chars
    .join("")
    .trim()
    .slice(-255);
  return clean || "upload";
}

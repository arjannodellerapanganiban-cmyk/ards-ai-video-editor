import path from "node:path";
import type { ContainerFamily, MediaInfo } from "./probe.ts";

/** Accepted upload extensions and the container family their contents must match. */
export const ACCEPTED_EXTENSIONS: Record<string, ContainerFamily> = {
  mp4: "mp4",
  mov: "mp4",
  m4v: "mp4",
  mkv: "matroska",
  webm: "matroska",
};

export const DEFAULT_VIDEO_CODECS = ["h264", "hevc", "vp8", "vp9", "av1"] as const;

const CODEC_NAMES: Record<string, string> = {
  h264: "H.264",
  hevc: "H.265/HEVC",
  vp8: "VP8",
  vp9: "VP9",
  av1: "AV1",
};

export interface ValidationLimits {
  maxDurationSec: number;
  allowedVideoCodecs: readonly string[];
}

export function extensionOf(filename: string): string {
  return path.extname(filename).slice(1).toLowerCase();
}

/** Cheap pre-upload check on the filename alone. Contents are verified after upload. */
export function isAcceptedFilename(filename: string): boolean {
  return extensionOf(filename) in ACCEPTED_EXTENSIONS;
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/**
 * Validates what the file actually IS (from ffprobe), not what its name claims.
 * Returns human-readable problems; empty means the file is accepted.
 */
export function validateMedia(
  info: MediaInfo,
  filename: string,
  limits: ValidationLimits,
): string[] {
  const problems: string[] = [];
  const ext = extensionOf(filename);
  const expected = ACCEPTED_EXTENSIONS[ext];

  if (!expected) {
    problems.push(
      `Files of type .${ext || "?"} are not accepted. Use ${Object.keys(ACCEPTED_EXTENSIONS)
        .map((e) => e.toUpperCase())
        .join(", ")}.`,
    );
  } else if (info.family === "other") {
    problems.push("This file is not a recognised video file.");
  } else if (info.family !== expected) {
    problems.push(`The file's contents do not match its .${ext} extension.`);
  }

  if (!info.video) {
    problems.push("This file has no video track.");
  } else {
    if (!limits.allowedVideoCodecs.includes(info.video.codec)) {
      problems.push(
        `Video codec "${info.video.codec}" is not supported. Supported: ${limits.allowedVideoCodecs
          .map((c) => CODEC_NAMES[c] ?? c)
          .join(", ")}.`,
      );
    }
    if (info.video.width < 16 || info.video.height < 16) {
      problems.push("The video resolution is too small.");
    }
  }

  if (!(info.durationSec > 0)) {
    problems.push("Could not determine the video's duration; the file may be damaged.");
  } else if (info.durationSec > limits.maxDurationSec) {
    problems.push(
      `The video is ${formatDuration(info.durationSec)} long; the maximum is ${formatDuration(
        limits.maxDurationSec,
      )}.`,
    );
  }
  return problems;
}

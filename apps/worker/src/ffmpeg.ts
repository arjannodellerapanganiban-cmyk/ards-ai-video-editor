import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Encoders and filters the render engine depends on. */
export const REQUIRED_ENCODERS = ["libx264", "aac"] as const;
export const REQUIRED_FILTERS = [
  "scale",
  "crop",
  "pad",
  "overlay",
  "xfade",
  "acrossfade",
  "ass",
  "subtitles",
  "drawtext",
  "amix",
  "sidechaincompress",
  "loudnorm",
  "silencedetect",
] as const;

export interface FfmpegCapabilities {
  version: string;
  missingEncoders: string[];
  missingFilters: string[];
  ok: boolean;
}

/** Parses `ffmpeg -version` output. Exported for testing. */
export function parseVersion(output: string): string {
  return /ffmpeg version (\S+)/.exec(output)?.[1] ?? "unknown";
}

/** Returns names from `ffmpeg -encoders` / `-filters` listings. Exported for testing. */
export function parseListing(output: string): Set<string> {
  const names = new Set<string>();
  for (const line of output.split("\n")) {
    const match = /^\s*[A-Z.|]{2,}\s+(\S+)\s/.exec(line);
    if (match?.[1]) names.add(match[1]);
  }
  return names;
}

export async function checkFfmpeg(ffmpegPath = "ffmpeg"): Promise<FfmpegCapabilities> {
  const [version, encoders, filters] = await Promise.all([
    run(ffmpegPath, ["-hide_banner", "-version"]),
    run(ffmpegPath, ["-hide_banner", "-encoders"]),
    run(ffmpegPath, ["-hide_banner", "-filters"]),
  ]);
  const encoderSet = parseListing(encoders.stdout);
  const filterSet = parseListing(filters.stdout);
  const missingEncoders = REQUIRED_ENCODERS.filter((e) => !encoderSet.has(e));
  const missingFilters = REQUIRED_FILTERS.filter((f) => !filterSet.has(f));
  return {
    version: parseVersion(version.stdout),
    missingEncoders,
    missingFilters,
    ok: missingEncoders.length === 0 && missingFilters.length === 0,
  };
}

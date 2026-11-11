import { run } from "./exec.ts";

export interface FfmpegRunOptions {
  ffmpegPath?: string;
  /** Total input duration, used to turn -progress output into a 0..1 ratio. */
  durationSec?: number;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal | undefined;
}

/** Parses `out_time_us=…` / `progress=end` lines from `ffmpeg -progress pipe:1`. */
export function progressFromLine(line: string, durationSec: number): number | null {
  if (line === "progress=end") return 1;
  const m = /^out_time_us=(\d+)$/.exec(line);
  if (!m || !(durationSec > 0)) return null;
  return Math.max(0, Math.min(1, Number(m[1]) / 1e6 / durationSec));
}

export async function runFfmpeg(args: string[], options: FfmpegRunOptions = {}): Promise<void> {
  const { durationSec = 0, onProgress } = options;
  await run(
    options.ffmpegPath ?? "ffmpeg",
    ["-hide_banner", "-nostdin", "-y", "-v", "error", "-progress", "pipe:1", "-nostats", ...args],
    {
      signal: options.signal,
      onStdoutLine: onProgress
        ? (line) => {
            const p = progressFromLine(line, durationSec);
            if (p !== null) onProgress(p);
          }
        : undefined,
    },
  );
}

/** Decodes the first frames to confirm FFmpeg can actually decode the video. */
export async function checkDecodable(input: string, ffmpegPath = "ffmpeg"): Promise<void> {
  await run(ffmpegPath, [
    "-hide_banner",
    "-nostdin",
    "-v",
    "error",
    "-xerror",
    "-i",
    input,
    "-map",
    "0:v:0",
    "-frames:v",
    "5",
    "-f",
    "null",
    "-",
  ]);
}

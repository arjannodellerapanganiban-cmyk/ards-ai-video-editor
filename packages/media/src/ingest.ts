import fs from "node:fs/promises";
import path from "node:path";
import {
  audioArgs,
  posterArgs,
  proxyArgs,
  thumbnailLayout,
  thumbsArgs,
  type ThumbnailLayout,
} from "./derive.ts";
import { CommandError } from "./exec.ts";
import { checkDecodable, runFfmpeg } from "./ffmpeg.ts";
import { sha256File } from "./hash.ts";
import { type MediaInfo, probeMedia } from "./probe.ts";
import { type ValidationLimits, validateMedia } from "./validate.ts";
import { computeWaveform, type Waveform } from "./waveform.ts";

/** The file is not an acceptable video. Not retryable. */
export class MediaRejectedError extends Error {
  constructor(public readonly problems: string[]) {
    super(problems.join(" "));
    this.name = "MediaRejectedError";
  }
}

export interface IngestOptions {
  /** Original filename, used to check the extension against the contents. */
  filename: string;
  limits: ValidationLimits;
  ffmpegPath?: string;
  ffprobePath?: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface IngestResult {
  info: MediaInfo;
  sha256: string;
  files: {
    proxy: string;
    poster: string;
    thumbs: string;
    audio: string | null;
    waveform: string | null;
  };
  thumbs: ThumbnailLayout;
  waveform: Waveform | null;
}

// Share of total progress per step (sums to 100).
const WEIGHTS = { probe: 3, proxy: 72, poster: 3, thumbs: 12, audio: 10 } as const;

/**
 * Full ingest of one video: probe → validate → decode check → proxy, poster,
 * thumbnail sprite, audio + waveform. The input is only ever READ; all
 * outputs go to `outDir`.
 */
export async function ingestVideo(
  input: string,
  outDir: string,
  options: IngestOptions,
): Promise<IngestResult> {
  const ffmpegPath = options.ffmpegPath ?? "ffmpeg";
  let done = 0;
  const report = (step: keyof typeof WEIGHTS, ratio: number) =>
    options.onProgress?.(Math.min(100, done + WEIGHTS[step] * ratio));
  const complete = (step: keyof typeof WEIGHTS) => {
    done += WEIGHTS[step];
    options.onProgress?.(Math.min(100, done));
  };

  // 1. Inspect real contents.
  let info: MediaInfo;
  try {
    info = await probeMedia(input, options.ffprobePath);
  } catch (err) {
    if (err instanceof CommandError) {
      throw new MediaRejectedError(["This file could not be read as a video; it may be damaged."]);
    }
    throw err;
  }
  const problems = validateMedia(info, options.filename, options.limits);
  if (problems.length > 0) throw new MediaRejectedError(problems);
  try {
    await checkDecodable(input, ffmpegPath);
  } catch (err) {
    if (err instanceof CommandError) {
      throw new MediaRejectedError([
        "The video could not be decoded. The file may be damaged or use an unsupported variant.",
      ]);
    }
    throw err;
  }
  complete("probe");

  await fs.mkdir(outDir, { recursive: true });
  const files = {
    proxy: path.join(outDir, "proxy.mp4"),
    poster: path.join(outDir, "poster.jpg"),
    thumbs: path.join(outDir, "thumbs.jpg"),
    audio: info.audio ? path.join(outDir, "audio.m4a") : null,
    waveform: info.audio ? path.join(outDir, "waveform.json") : null,
  };
  const run = (args: string[], step: keyof typeof WEIGHTS) =>
    runFfmpeg(args, {
      ffmpegPath,
      durationSec: info.durationSec,
      onProgress: (r) => report(step, r),
      signal: options.signal,
    });

  // 2. Checksum (I/O bound) runs alongside the proxy encode (CPU bound).
  const hashing = sha256File(input);
  await run(proxyArgs(input, files.proxy, info), "proxy");
  complete("proxy");
  await run(posterArgs(input, files.poster, info), "poster");
  complete("poster");
  const layout = thumbnailLayout(info);
  await run(thumbsArgs(input, files.thumbs, info, layout), "thumbs");
  complete("thumbs");

  let waveform: Waveform | null = null;
  if (files.audio && files.waveform) {
    await run(audioArgs(input, files.audio), "audio");
    waveform = await computeWaveform(files.audio, ffmpegPath);
    await fs.writeFile(files.waveform, JSON.stringify(waveform));
  }
  complete("audio");

  return { info, sha256: await hashing, files, thumbs: layout, waveform };
}

import { spawn } from "node:child_process";
import { WAVEFORM_SAMPLE_RATE, waveformPcmArgs } from "./derive.ts";
import { CommandError, lastLines } from "./exec.ts";

export const PEAKS_PER_SECOND = 20;

export interface Waveform {
  version: 1;
  peaksPerSecond: number;
  /** Peak absolute amplitude per bucket, 0..1 rounded to 3 decimals. */
  peaks: number[];
}

/**
 * Streaming peak accumulator: memory stays constant regardless of duration
 * (a 30-minute video is ~14M samples).
 */
export class PeakAccumulator {
  private readonly bucketSize: number;
  private current = 0;
  private filled = 0;
  private leftover = Buffer.alloc(0);
  readonly peaks: number[] = [];

  constructor(sampleRate = WAVEFORM_SAMPLE_RATE, peaksPerSecond = PEAKS_PER_SECOND) {
    this.bucketSize = Math.max(1, Math.round(sampleRate / peaksPerSecond));
  }

  pushSample(sample: number): void {
    const abs = Math.abs(sample);
    if (Number.isFinite(abs) && abs > this.current) this.current = Math.min(1, abs);
    if (++this.filled === this.bucketSize) this.flushBucket();
  }

  /** Accepts little-endian float32 bytes, handling chunks split mid-sample. */
  pushBytes(chunk: Buffer): void {
    const data = this.leftover.length ? Buffer.concat([this.leftover, chunk]) : chunk;
    const usable = data.length - (data.length % 4);
    for (let i = 0; i < usable; i += 4) this.pushSample(data.readFloatLE(i));
    this.leftover = Buffer.from(data.subarray(usable));
  }

  finish(): number[] {
    if (this.filled > 0) this.flushBucket();
    return this.peaks;
  }

  private flushBucket(): void {
    this.peaks.push(Math.round(this.current * 1000) / 1000);
    this.current = 0;
    this.filled = 0;
  }
}

export function computeWaveform(input: string, ffmpegPath = "ffmpeg"): Promise<Waveform> {
  return new Promise((resolve, reject) => {
    const acc = new PeakAccumulator();
    const child = spawn(ffmpegPath, waveformPcmArgs(input), { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => acc.pushBytes(chunk));
    child.stderr.on("data", (c: Buffer) => {
      stderr = (stderr + c.toString()).slice(-4000);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(
          new CommandError(`waveform extraction failed: ${lastLines(stderr, 3)}`, code, stderr),
        );
        return;
      }
      resolve({ version: 1, peaksPerSecond: PEAKS_PER_SECOND, peaks: acc.finish() });
    });
  });
}

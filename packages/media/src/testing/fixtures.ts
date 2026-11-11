import fs from "node:fs/promises";
import path from "node:path";
import { run } from "../exec.ts";

/**
 * Synthetic test clips that mimic real-world footage (generated on demand,
 * never committed). Real client footage can be tested with `pnpm samples:report`.
 */
export interface FixtureSpec {
  description: string;
  /** Builds the file at `out`, using `tmp` for intermediates. */
  build: (out: string, tmp: string, ffmpeg: string) => Promise<void>;
}

async function enc(ffmpeg: string, args: string[]): Promise<void> {
  await run(ffmpeg, ["-hide_banner", "-nostdin", "-y", "-v", "error", ...args]);
}

const src = (size: string, rate: number, dur: number, tone = 440) => [
  "-f",
  "lavfi",
  "-i",
  `testsrc2=s=${size}:r=${rate}:d=${dur}`,
  "-f",
  "lavfi",
  "-i",
  `sine=f=${tone}:d=${dur}`,
];

/** Re-mux with a display-matrix rotation, like phones store portrait video. */
async function withRotation(ffmpeg: string, input: string, out: string, rotation: number) {
  await enc(ffmpeg, [
    "-display_rotation:v:0",
    String(rotation),
    "-i",
    input,
    "-c",
    "copy",
    "-map_metadata",
    "0",
    "-movflags",
    "use_metadata_tags",
    out,
  ]);
}

export const FIXTURES = {
  "camera-landscape-1080p.mp4": {
    description: "Camera-style 1920x1080 H.264 + AAC, 30 fps",
    build: (out, _tmp, ff) =>
      enc(ff, [
        ...src("1920x1080", 30, 3),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        "-shortest",
        out,
      ]),
  },
  "iphone-portrait-hevc-hdr.mov": {
    description: "iPhone-style HEVC 10-bit HLG HDR, stored landscape + 90° rotation, Apple tags",
    build: async (out, tmp, ff) => {
      const raw = path.join(tmp, "iphone-raw.mov");
      await enc(ff, [
        ...src("1920x1080", 30, 3, 300),
        "-c:v",
        "libx265",
        "-preset",
        "ultrafast",
        "-x265-params",
        "log-level=error",
        "-pix_fmt",
        "yuv420p10le",
        "-tag:v",
        "hvc1",
        "-color_primaries",
        "bt2020",
        "-color_trc",
        "arib-std-b67",
        "-colorspace",
        "bt2020nc",
        "-c:a",
        "aac",
        "-shortest",
        "-metadata",
        "com.apple.quicktime.make=Apple",
        "-metadata",
        "com.apple.quicktime.model=iPhone 15 Pro",
        "-metadata",
        "com.apple.quicktime.software=17.5",
        "-movflags",
        "use_metadata_tags",
        "-f",
        "mov",
        raw,
      ]);
      await withRotation(ff, raw, out, 90);
    },
  },
  "android-portrait-vfr.mp4": {
    description: "Android-style H.264 variable frame rate, stored landscape + 270° rotation",
    build: async (out, tmp, ff) => {
      const raw = path.join(tmp, "android-raw.mp4");
      await enc(ff, [
        ...src("1280x720", 30, 3, 500),
        "-vf",
        "select='not(eq(mod(n\\,4)\\,1))+lt(n\\,10)'",
        "-fps_mode",
        "vfr",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        "-shortest",
        "-metadata",
        "com.android.manufacturer=Google",
        "-metadata",
        "com.android.model=Pixel 8",
        "-movflags",
        "use_metadata_tags",
        raw,
      ]);
      await withRotation(ff, raw, out, 270);
    },
  },
  "screen-recording-noaudio.m4v": {
    description: "1280x720 H.264 screen recording without audio",
    build: (out, _tmp, ff) =>
      enc(ff, [
        "-f",
        "lavfi",
        "-i",
        "testsrc2=s=1280x720:r=25:d=2",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-f",
        "mp4",
        out,
      ]),
  },
  "square-vp9.webm": {
    description: "720x720 VP9 + Opus WebM",
    build: (out, _tmp, ff) =>
      enc(ff, [
        ...src("720x720", 24, 2),
        "-c:v",
        "libvpx-vp9",
        "-deadline",
        "realtime",
        "-cpu-used",
        "8",
        "-c:a",
        "libopus",
        "-shortest",
        out,
      ]),
  },
  "small-h264.mkv": {
    description: "640x360 H.264 + AAC Matroska",
    build: (out, _tmp, ff) =>
      enc(ff, [
        ...src("640x360", 30, 2),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        "-shortest",
        out,
      ]),
  },
  // ---- Files that must be rejected ----
  "not-a-video.mp4": {
    description: "Text file renamed to .mp4",
    build: (out) => fs.writeFile(out, "this is not a video\n".repeat(100)),
  },
  "truncated.mov": {
    description: "Damaged upload: first 20 KB of a MOV whose index is at the end",
    build: async (out, tmp, ff) => {
      const full = path.join(tmp, "full.mov");
      await enc(ff, [
        ...src("640x360", 30, 2),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        "-shortest",
        full,
      ]);
      const fh = await fs.open(full);
      const buf = Buffer.alloc(20_000);
      await fh.read(buf, 0, buf.length, 0);
      await fh.close();
      await fs.writeFile(out, buf);
    },
  },
  "audio-only.mp4": {
    description: "MP4 with only an audio track",
    build: (out, _tmp, ff) => enc(ff, ["-f", "lavfi", "-i", "sine=d=2", "-c:a", "aac", out]),
  },
  "mp4-renamed.mkv": {
    description: "MP4 file renamed to .mkv (contents do not match extension)",
    build: (out, _tmp, ff) =>
      enc(ff, [
        ...src("640x360", 30, 1),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        "-shortest",
        "-f",
        "mp4",
        out,
      ]),
  },
} satisfies Record<string, FixtureSpec>;

export type FixtureName = keyof typeof FIXTURES;

/** Generates all fixtures into `dir` (skips ones that already exist). */
export async function generateFixtures(
  dir: string,
  options: { ffmpeg?: string; only?: FixtureName[] } = {},
): Promise<Record<FixtureName, string>> {
  const ffmpeg = options.ffmpeg ?? "ffmpeg";
  await fs.mkdir(dir, { recursive: true });
  const tmp = await fs.mkdtemp(path.join(dir, ".tmp-"));
  const out = {} as Record<FixtureName, string>;
  try {
    for (const [name, spec] of Object.entries(FIXTURES) as [FixtureName, FixtureSpec][]) {
      if (options.only && !options.only.includes(name)) continue;
      const file = path.join(dir, name);
      out[name] = file;
      try {
        await fs.access(file);
      } catch {
        await spec.build(file, tmp, ffmpeg);
      }
    }
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
  return out;
}

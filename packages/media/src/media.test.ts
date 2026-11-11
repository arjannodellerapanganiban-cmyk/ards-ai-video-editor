import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DEFAULT_VIDEO_CODECS,
  MediaRejectedError,
  PeakAccumulator,
  type MediaInfo,
  type RawProbe,
  ingestVideo,
  isAcceptedFilename,
  orientationOf,
  parseProbe,
  parseRate,
  probeMedia,
  progressFromLine,
  proxyArgs,
  sha256File,
  thumbnailLayout,
  validateMedia,
} from "./index.ts";
import { generateFixtures, type FixtureName } from "./testing/fixtures.ts";

const LIMITS = { maxDurationSec: 1800, allowedVideoCodecs: DEFAULT_VIDEO_CODECS };

const iphoneRaw: RawProbe = {
  streams: [
    {
      codec_type: "video",
      codec_name: "hevc",
      profile: "Main 10",
      width: 1920,
      height: 1080,
      r_frame_rate: "30/1",
      avg_frame_rate: "30/1",
      pix_fmt: "yuv420p10le",
      color_transfer: "arib-std-b67",
      color_primaries: "bt2020",
      side_data_list: [{ side_data_type: "Display Matrix", rotation: -90 }],
    },
    { codec_type: "audio", codec_name: "aac", channels: 2, sample_rate: "44100" },
  ],
  format: {
    format_name: "mov,mp4,m4a,3gp,3g2,mj2",
    duration: "12.5",
    size: "1000",
    tags: {
      major_brand: "qt  ",
      "com.apple.quicktime.make": "Apple",
      "com.apple.quicktime.model": "iPhone 15 Pro",
    },
  },
};

describe("parseProbe", () => {
  it("normalises iPhone portrait HDR metadata", () => {
    const info = parseProbe(iphoneRaw);
    expect(info.family).toBe("mp4");
    expect(info.video).toMatchObject({
      codec: "hevc",
      codedWidth: 1920,
      codedHeight: 1080,
      width: 1080,
      height: 1920,
      rotation: 270,
      hdr: "hlg",
      bitDepth: 10,
      isVfr: false,
    });
    expect(orientationOf(info.video!)).toBe("portrait");
    expect(info.device).toEqual({ make: "Apple", model: "iPhone 15 Pro", software: null });
    expect(info.audio).toMatchObject({ codec: "aac", channels: 2, sampleRate: 44100 });
  });

  it("ignores cover-art streams and handles missing data", () => {
    const info = parseProbe({
      streams: [
        {
          codec_type: "video",
          codec_name: "mjpeg",
          width: 10,
          height: 10,
          disposition: { attached_pic: 1 },
        },
      ],
      format: { format_name: "mov,mp4,m4a,3gp,3g2,mj2" },
    });
    expect(info.video).toBeNull();
    expect(info.durationSec).toBe(0);
  });

  it("parses frame rates", () => {
    expect(parseRate("30000/1001")).toBe(29.97);
    expect(parseRate("0/0")).toBeNull();
    expect(parseRate(undefined)).toBeNull();
  });
});

describe("validateMedia", () => {
  const ok = parseProbe(iphoneRaw);
  it("accepts a valid file", () => {
    expect(validateMedia(ok, "IMG_0001.MOV", LIMITS)).toEqual([]);
  });
  it("rejects unsupported extensions, mismatched contents and long videos", () => {
    expect(validateMedia(ok, "clip.avi", LIMITS)[0]).toMatch(/not accepted/);
    expect(validateMedia(ok, "clip.webm", LIMITS)[0]).toMatch(/do not match/);
    expect(validateMedia(ok, "a.mov", { ...LIMITS, maxDurationSec: 10 })[0]).toBe(
      "The video is 0:13 long; the maximum is 0:10.",
    );
  });
  it("rejects unsupported codecs and audio-only files", () => {
    const prores: MediaInfo = { ...ok, video: { ...ok.video!, codec: "prores" } };
    expect(validateMedia(prores, "a.mov", LIMITS)[0]).toMatch(/prores.*not supported/);
    expect(validateMedia({ ...ok, video: null }, "a.mp4", LIMITS)).toContain(
      "This file has no video track.",
    );
  });
  it("checks filenames before upload", () => {
    expect(isAcceptedFilename("A.MOV")).toBe(true);
    expect(isAcceptedFilename("a.avi")).toBe(false);
  });
});

describe("derived output plans", () => {
  const info = parseProbe(iphoneRaw);
  it("tone-maps HDR and keeps portrait previews portrait", () => {
    const args = proxyArgs("in", "out", info).join(" ");
    expect(args).toContain("tonemap=tonemap=hable");
    expect(args).toContain("scale='min(720,iw)':-2");
    expect(args).toContain("-c:a aac");
  });
  it("drops audio when there is none", () => {
    expect(proxyArgs("in", "out", { ...info, audio: null })).toContain("-an");
  });
  it("lays out at most 100 thumbnails", () => {
    expect(thumbnailLayout({ ...info, durationSec: 5 })).toMatchObject({
      count: 5,
      columns: 5,
      rows: 1,
      tileWidth: 50,
    });
    expect(thumbnailLayout({ ...info, durationSec: 1800 })).toMatchObject({
      count: 100,
      interval: 18,
      rows: 10,
    });
  });
  it("parses ffmpeg progress", () => {
    expect(progressFromLine("out_time_us=5000000", 10)).toBe(0.5);
    expect(progressFromLine("progress=end", 10)).toBe(1);
    expect(progressFromLine("bitrate=1", 10)).toBeNull();
  });
});

describe("PeakAccumulator", () => {
  it("computes per-bucket peaks across chunks split mid-sample", () => {
    const acc = new PeakAccumulator(4, 2); // 2 samples per bucket
    const buf = Buffer.alloc(5 * 4);
    [0.1, -0.5, 0.25, 0.2, -1.5].forEach((v, i) => buf.writeFloatLE(v, i * 4));
    acc.pushBytes(buf.subarray(0, 6));
    acc.pushBytes(buf.subarray(6));
    expect(acc.finish()).toEqual([0.5, 0.25, 1]);
  });
});

// ---------------------------------------------------------------------------
// Real FFmpeg integration: generated iPhone/Android/camera-style clips.
// ---------------------------------------------------------------------------
describe.skipIf(process.env.SKIP_FFMPEG_TESTS === "1")("ingest with real FFmpeg", () => {
  let dir: string;
  let files: Record<FixtureName, string>;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "ards-media-test-"));
    files = await generateFixtures(path.join(dir, "fixtures"));
  }, 120_000);
  afterAll(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  const expectations: {
    name: FixtureName;
    codec: string;
    size: [number, number];
    orientation: string;
    hdr?: string;
    vfr?: boolean;
    audio: boolean;
    make?: string;
  }[] = [
    {
      name: "camera-landscape-1080p.mp4",
      codec: "h264",
      size: [1920, 1080],
      orientation: "landscape",
      audio: true,
    },
    {
      name: "iphone-portrait-hevc-hdr.mov",
      codec: "hevc",
      size: [1080, 1920],
      orientation: "portrait",
      hdr: "hlg",
      audio: true,
      make: "Apple",
    },
    {
      name: "android-portrait-vfr.mp4",
      codec: "h264",
      size: [720, 1280],
      orientation: "portrait",
      vfr: true,
      audio: true,
      make: "Google",
    },
    {
      name: "screen-recording-noaudio.m4v",
      codec: "h264",
      size: [1280, 720],
      orientation: "landscape",
      audio: false,
    },
    { name: "square-vp9.webm", codec: "vp9", size: [720, 720], orientation: "square", audio: true },
    {
      name: "small-h264.mkv",
      codec: "h264",
      size: [640, 360],
      orientation: "landscape",
      audio: true,
    },
  ];

  for (const e of expectations) {
    it(`ingests ${e.name}`, async () => {
      const input = files[e.name];
      const before = await fs.stat(input);
      const hashBefore = await sha256File(input);
      const progress: number[] = [];

      const result = await ingestVideo(input, path.join(dir, "out", e.name), {
        filename: e.name,
        limits: LIMITS,
        onProgress: (p) => progress.push(p),
      });

      // Detected metadata
      const v = result.info.video!;
      expect(v.codec).toBe(e.codec);
      expect([v.width, v.height]).toEqual(e.size);
      expect(orientationOf(v)).toBe(e.orientation);
      expect(v.hdr).toBe(e.hdr ?? null);
      if (e.vfr) expect(v.isVfr).toBe(true);
      expect(result.info.audio !== null).toBe(e.audio);
      if (e.make) expect(result.info.device?.make).toBe(e.make);

      // Original untouched, checksum recorded
      expect(result.sha256).toBe(hashBefore);
      expect(await sha256File(input)).toBe(hashBefore);
      expect((await fs.stat(input)).mtimeMs).toBe(before.mtimeMs);

      // Preview: browser-friendly H.264, display orientation, short side <= 720, <= 30 fps, SDR
      const proxy = await probeMedia(result.files.proxy);
      expect(proxy.video).toMatchObject({
        codec: "h264",
        pixFmt: "yuv420p",
        rotation: 0,
        hdr: null,
      });
      expect(orientationOf(proxy.video!)).toBe(e.orientation);
      expect(Math.min(proxy.video!.width, proxy.video!.height)).toBe(Math.min(720, ...e.size));
      expect(proxy.video!.avgFps).toBeLessThanOrEqual(30);
      expect(proxy.audio !== null).toBe(e.audio);
      expect(Math.abs(proxy.durationSec - result.info.durationSec)).toBeLessThan(0.3);

      // Poster and thumbnail sprite
      const poster = await probeMedia(result.files.poster);
      expect(orientationOf(poster.video!)).toBe(e.orientation);
      const sprite = await probeMedia(result.files.thumbs);
      expect(sprite.video!.width).toBe(result.thumbs.columns * result.thumbs.tileWidth);
      expect(sprite.video!.height).toBe(result.thumbs.rows * result.thumbs.tileHeight);

      // Audio + waveform
      if (e.audio) {
        const audio = await probeMedia(result.files.audio!);
        expect(audio.audio?.codec).toBe("aac");
        expect(audio.video).toBeNull();
        const peaks = result.waveform!.peaks;
        expect(Math.abs(peaks.length - result.info.durationSec * 20)).toBeLessThanOrEqual(2);
        expect(Math.max(...peaks)).toBeGreaterThan(0.05);
      } else {
        expect(result.files.audio).toBeNull();
        expect(result.waveform).toBeNull();
      }

      // Progress is monotonic and finishes at 100
      expect(progress.at(-1)).toBe(100);
      expect(progress.every((p, i) => i === 0 || p >= progress[i - 1]!)).toBe(true);
    }, 60_000);
  }

  const rejections: [FixtureName, RegExp][] = [
    ["not-a-video.mp4", /could not be read as a video/],
    ["truncated.mov", /could not be read|damaged/],
    ["audio-only.mp4", /no video track/],
    ["mp4-renamed.mkv", /do not match its \.mkv extension/],
  ];
  for (const [name, message] of rejections) {
    it(`rejects ${name}`, async () => {
      const err = await ingestVideo(files[name], path.join(dir, "out", name), {
        filename: name,
        limits: LIMITS,
      }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(MediaRejectedError);
      expect((err as Error).message).toMatch(message);
    });
  }

  it("rejects videos longer than the configured maximum", async () => {
    const err = await ingestVideo(files["small-h264.mkv"], path.join(dir, "out", "long"), {
      filename: "small-h264.mkv",
      limits: { ...LIMITS, maxDurationSec: 1 },
    }).catch((e: unknown) => e);
    expect((err as Error).message).toMatch(/maximum is 0:01/);
  });
});

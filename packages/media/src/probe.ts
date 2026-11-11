import { run } from "./exec.ts";

export type ContainerFamily = "mp4" | "matroska" | "other";
export type HdrFormat = "hlg" | "pq";

export interface VideoStreamInfo {
  codec: string;
  profile: string | null;
  codedWidth: number;
  codedHeight: number;
  /** Display size after applying rotation. */
  width: number;
  height: number;
  /** Rotation from the display matrix, counter-clockwise degrees in [0, 360). */
  rotation: number;
  fps: number | null;
  avgFps: number | null;
  isVfr: boolean;
  pixFmt: string | null;
  bitDepth: number;
  colorTransfer: string | null;
  colorPrimaries: string | null;
  colorSpace: string | null;
  hdr: HdrFormat | null;
}

export interface AudioStreamInfo {
  codec: string;
  channels: number;
  sampleRate: number;
  channelLayout: string | null;
}

export interface DeviceInfo {
  make: string | null;
  model: string | null;
  software: string | null;
}

export interface MediaInfo {
  formatName: string;
  family: ContainerFamily;
  /** e.g. "qt  " (QuickTime/iPhone), "isom", "mp42". */
  majorBrand: string | null;
  durationSec: number;
  sizeBytes: number;
  bitRate: number | null;
  video: VideoStreamInfo | null;
  audio: AudioStreamInfo | null;
  creationTime: string | null;
  device: DeviceInfo | null;
}

export type Orientation = "landscape" | "portrait" | "square";

interface RawStream {
  codec_type?: string;
  codec_name?: string;
  profile?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  pix_fmt?: string;
  bits_per_raw_sample?: string;
  color_transfer?: string;
  color_primaries?: string;
  color_space?: string;
  channels?: number;
  sample_rate?: string;
  channel_layout?: string;
  disposition?: { attached_pic?: number };
  side_data_list?: { side_data_type?: string; rotation?: number }[];
  tags?: Record<string, string>;
}

export interface RawProbe {
  streams?: RawStream[];
  format?: {
    format_name?: string;
    duration?: string;
    size?: string;
    bit_rate?: string;
    tags?: Record<string, string>;
  };
}

export async function ffprobe(file: string, ffprobePath = "ffprobe"): Promise<RawProbe> {
  const { stdout } = await run(
    ffprobePath,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
    { captureStdout: true },
  );
  return JSON.parse(stdout) as RawProbe;
}

export async function probeMedia(file: string, ffprobePath = "ffprobe"): Promise<MediaInfo> {
  return parseProbe(await ffprobe(file, ffprobePath));
}

export function parseRate(rate: string | undefined): number | null {
  if (!rate) return null;
  const [num, den] = rate.split("/").map(Number);
  if (!num || !Number.isFinite(num)) return null;
  const value = den ? num / den : num;
  return Number.isFinite(value) && value > 0 && value < 1000
    ? Math.round(value * 1000) / 1000
    : null;
}

const num = (v: string | undefined): number | null => {
  const n = Number(v);
  return v !== undefined && Number.isFinite(n) ? n : null;
};

function lowerKeys(tags: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tags ?? {})) out[k.toLowerCase()] = v;
  return out;
}

function family(formatName: string): ContainerFamily {
  if (formatName.includes("mp4") || formatName.includes("mov")) return "mp4";
  if (formatName.includes("matroska") || formatName.includes("webm")) return "matroska";
  return "other";
}

function rotationOf(stream: RawStream): number {
  const fromMatrix = stream.side_data_list?.find((s) => s.side_data_type === "Display Matrix");
  const raw = fromMatrix?.rotation ?? num(stream.tags?.rotate ?? undefined) ?? 0;
  const r = Math.round(raw / 90) * 90;
  return ((r % 360) + 360) % 360;
}

function bitDepth(stream: RawStream): number {
  const raw = num(stream.bits_per_raw_sample);
  if (raw) return raw;
  const m = /p(\d{2})(le|be)?$/.exec(stream.pix_fmt ?? "");
  return m?.[1] ? Number(m[1]) : 8;
}

function hdrOf(transfer: string | undefined): HdrFormat | null {
  if (transfer === "arib-std-b67") return "hlg";
  if (transfer === "smpte2084") return "pq";
  return null;
}

function deviceOf(tags: Record<string, string>): DeviceInfo | null {
  const make =
    tags["com.apple.quicktime.make"] ?? tags["com.android.manufacturer"] ?? tags["make"] ?? null;
  const model =
    tags["com.apple.quicktime.model"] ?? tags["com.android.model"] ?? tags["model"] ?? null;
  const software =
    tags["com.apple.quicktime.software"] ?? tags["com.android.version"] ?? tags["software"] ?? null;
  return make || model || software ? { make, model, software } : null;
}

/** Normalises raw ffprobe JSON into the platform's MediaInfo. Pure; unit-tested. */
export function parseProbe(raw: RawProbe): MediaInfo {
  const formatName = raw.format?.format_name ?? "unknown";
  const tags = lowerKeys(raw.format?.tags);
  const streams = raw.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const a = streams.find((s) => s.codec_type === "audio");

  let video: VideoStreamInfo | null = null;
  if (v && v.codec_name && v.width && v.height) {
    const rotation = rotationOf(v);
    const swap = rotation === 90 || rotation === 270;
    const fps = parseRate(v.r_frame_rate);
    const avgFps = parseRate(v.avg_frame_rate);
    video = {
      codec: v.codec_name,
      profile: v.profile ?? null,
      codedWidth: v.width,
      codedHeight: v.height,
      width: swap ? v.height : v.width,
      height: swap ? v.width : v.height,
      rotation,
      fps,
      avgFps,
      isVfr: fps !== null && avgFps !== null && Math.abs(fps - avgFps) / fps > 0.05,
      pixFmt: v.pix_fmt ?? null,
      bitDepth: bitDepth(v),
      colorTransfer: v.color_transfer ?? null,
      colorPrimaries: v.color_primaries ?? null,
      colorSpace: v.color_space ?? null,
      hdr: hdrOf(v.color_transfer),
    };
  }

  const audio: AudioStreamInfo | null =
    a && a.codec_name
      ? {
          codec: a.codec_name,
          channels: a.channels ?? 0,
          sampleRate: num(a.sample_rate) ?? 0,
          channelLayout: a.channel_layout ?? null,
        }
      : null;

  return {
    formatName,
    family: family(formatName),
    majorBrand: tags["major_brand"]?.trim() ? tags["major_brand"] : null,
    durationSec: num(raw.format?.duration) ?? 0,
    sizeBytes: num(raw.format?.size) ?? 0,
    bitRate: num(raw.format?.bit_rate),
    video,
    audio,
    creationTime: tags["com.apple.quicktime.creationdate"] ?? tags["creation_time"] ?? null,
    device: deviceOf(tags),
  };
}

export function orientationOf(video: Pick<VideoStreamInfo, "width" | "height">): Orientation {
  const ratio = video.width / video.height;
  if (ratio > 1.05) return "landscape";
  if (ratio < 0.95) return "portrait";
  return "square";
}

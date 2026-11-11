import type { MediaInfo, VideoStreamInfo } from "./probe.ts";

/**
 * Pure builders for FFmpeg arguments. FFmpeg auto-rotates on decode, so
 * filters operate on display-oriented frames (portrait stays portrait).
 */

export const PROXY_SHORT_SIDE = 720;
export const PROXY_MAX_FPS = 30;
export const THUMB_HEIGHT = 90;
export const THUMB_COLUMNS = 10;
export const MAX_THUMBS = 100;

const ZSCALE_TRANSFER: Record<string, string> = { hlg: "arib-std-b67", pq: "smpte2084" };

/** HDR (iPhone HLG / PQ) → SDR BT.709 so previews look right in browsers. */
export function toneMapFilter(video: VideoStreamInfo): string[] {
  if (!video.hdr) return [];
  return [
    `zscale=tin=${ZSCALE_TRANSFER[video.hdr]}:pin=bt2020:min=bt2020nc:t=linear:npl=100`,
    "format=gbrpf32le",
    "zscale=p=bt709",
    "tonemap=tonemap=hable:desat=0",
    "zscale=t=bt709:m=bt709:r=tv",
  ];
}

/** Scale so the SHORT side is at most `short` px (never upscale), keeping even dimensions. */
export function scaleShortSide(video: VideoStreamInfo, short: number): string {
  return video.width >= video.height
    ? `scale=-2:'min(${short},ih)':flags=bicubic`
    : `scale='min(${short},iw)':-2:flags=bicubic`;
}

export function proxyFps(video: VideoStreamInfo): number {
  const src = video.avgFps ?? video.fps ?? PROXY_MAX_FPS;
  return Math.max(1, Math.min(PROXY_MAX_FPS, Math.round(src)));
}

export function proxyArgs(input: string, output: string, info: MediaInfo): string[] {
  const video = requireVideo(info);
  const vf = [
    scaleShortSide(video, PROXY_SHORT_SIDE),
    ...toneMapFilter(video),
    "format=yuv420p",
    "setsar=1",
  ];
  const audio = info.audio
    ? ["-map", "0:a:0", "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-ar", "48000"]
    : ["-an"];
  return [
    "-i",
    input,
    "-map",
    "0:v:0",
    ...audio,
    "-vf",
    vf.join(","),
    "-r",
    String(proxyFps(video)),
    "-fps_mode",
    "cfr",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "26",
    "-maxrate",
    "2500k",
    "-bufsize",
    "5000k",
    "-profile:v",
    "high",
    "-sn",
    "-dn",
    "-map_metadata",
    "-1",
    "-movflags",
    "+faststart",
    output,
  ];
}

export function posterTime(durationSec: number): number {
  return Math.round(Math.min(1, durationSec * 0.1) * 1000) / 1000;
}

export function posterArgs(input: string, output: string, info: MediaInfo): string[] {
  const video = requireVideo(info);
  const vf = [scaleShortSide(video, PROXY_SHORT_SIDE), ...toneMapFilter(video), "format=yuvj420p"];
  return [
    "-ss",
    String(posterTime(info.durationSec)),
    "-i",
    input,
    "-map",
    "0:v:0",
    "-frames:v",
    "1",
    "-vf",
    vf.join(","),
    "-q:v",
    "3",
    output,
  ];
}

export interface ThumbnailLayout {
  interval: number;
  count: number;
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
}

export function thumbnailLayout(info: MediaInfo): ThumbnailLayout {
  const video = requireVideo(info);
  const duration = Math.max(info.durationSec, 0.001);
  const interval = Math.max(1, Math.ceil((duration / MAX_THUMBS) * 100) / 100);
  const count = Math.max(1, Math.min(MAX_THUMBS, Math.ceil(duration / interval)));
  const columns = Math.min(THUMB_COLUMNS, count);
  const tileWidth = Math.max(2, Math.round((THUMB_HEIGHT * video.width) / video.height / 2) * 2);
  return {
    interval,
    count,
    columns,
    rows: Math.ceil(count / columns),
    tileWidth,
    tileHeight: THUMB_HEIGHT,
  };
}

/** One sprite sheet image with `count` evenly spaced frames. */
export function thumbsArgs(
  input: string,
  output: string,
  info: MediaInfo,
  layout: ThumbnailLayout,
): string[] {
  const video = requireVideo(info);
  const vf = [
    `fps=1/${layout.interval}`,
    `scale=${layout.tileWidth}:${layout.tileHeight}:flags=bicubic`,
    ...toneMapFilter(video),
    "format=yuvj420p",
    `tile=${layout.columns}x${layout.rows}`,
  ];
  // For long videos only decode keyframes: much faster, thumbnails are approximate.
  const skip = info.durationSec > 120 ? ["-skip_frame", "nokey"] : [];
  return [
    ...skip,
    "-i",
    input,
    "-map",
    "0:v:0",
    "-vf",
    vf.join(","),
    "-frames:v",
    "1",
    "-q:v",
    "4",
    output,
  ];
}

/** Extracts the audio track as AAC (used for waveform now, transcription in Phase 3). */
export function audioArgs(input: string, output: string): string[] {
  return [
    "-i",
    input,
    "-map",
    "0:a:0",
    "-vn",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ac",
    "2",
    "-ar",
    "48000",
    "-map_metadata",
    "-1",
    "-movflags",
    "+faststart",
    output,
  ];
}

export const WAVEFORM_SAMPLE_RATE = 8000;

/** Decodes audio to raw mono float32 PCM on stdout for peak computation. */
export function waveformPcmArgs(input: string): string[] {
  return [
    "-hide_banner",
    "-nostdin",
    "-v",
    "error",
    "-i",
    input,
    "-map",
    "0:a:0",
    "-ac",
    "1",
    "-ar",
    String(WAVEFORM_SAMPLE_RATE),
    "-f",
    "f32le",
    "pipe:1",
  ];
}

function requireVideo(info: MediaInfo): VideoStreamInfo {
  if (!info.video) throw new Error("Media has no video stream");
  return info.video;
}

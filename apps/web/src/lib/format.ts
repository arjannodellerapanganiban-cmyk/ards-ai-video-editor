import { OUTPUT_PRESETS, type OutputPreset } from "@ards/timeline";

export function describePreset(preset: OutputPreset): string {
  return `${preset.label} · ${preset.width}×${preset.height} @ ${preset.fps}fps`;
}

export const OUTPUT_FORMATS: string[] = Object.values(OUTPUT_PRESETS).map(describePreset);

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const CODECS: Record<string, string> = {
  h264: "H.264",
  hevc: "HEVC",
  vp8: "VP8",
  vp9: "VP9",
  av1: "AV1",
  aac: "AAC",
  opus: "Opus",
};
export const codecLabel = (c: string | null | undefined) =>
  c ? (CODECS[c] ?? c.toUpperCase()) : "—";

export function resolutionLabel(width: number, height: number): string {
  const short = Math.min(width, height);
  const tag =
    short >= 2160
      ? "4K"
      : short >= 1440
        ? "1440p"
        : short >= 1080
          ? "1080p"
          : short >= 720
            ? "720p"
            : `${short}p`;
  return `${width}×${height} · ${tag}`;
}

export function fileExtension(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

/** Client-side pre-check before uploading (the server re-validates the real contents). */
export function precheckFile(file: File, accepted: string[], maxBytes: number): string | null {
  if (!accepted.includes(fileExtension(file.name))) {
    return `Not a supported file type. Use ${accepted.map((e) => e.toUpperCase()).join(", ")}.`;
  }
  if (file.size > maxBytes)
    return `File is ${formatBytes(file.size)}; the limit is ${formatBytes(maxBytes)}.`;
  if (file.size === 0) return "File is empty.";
  return null;
}

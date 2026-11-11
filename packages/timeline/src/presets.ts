/** Export formats delivered by the platform. Both are H.264 + AAC MP4. */
export const OUTPUT_PRESETS = {
  vertical: { id: "vertical", label: "Vertical 9:16", width: 1080, height: 1920, fps: 30 },
  landscape: { id: "landscape", label: "Landscape 16:9", width: 1920, height: 1080, fps: 30 },
} as const;

export type OutputPresetId = keyof typeof OUTPUT_PRESETS;
export type OutputPreset = (typeof OUTPUT_PRESETS)[OutputPresetId];

export const OUTPUT_PRESET_IDS = Object.keys(OUTPUT_PRESETS) as OutputPresetId[];

/** Shared encoder settings, matched to what was verified on the dev environment. */
export const ENCODING_DEFAULTS = {
  videoCodec: "libx264",
  pixelFormat: "yuv420p",
  crf: 20,
  preset: "veryfast",
  audioCodec: "aac",
  audioBitrate: "192k",
  /** Integrated loudness target (LUFS), typical for social platforms. */
  loudnessTarget: -14,
  truePeak: -1.5,
} as const;

import { OUTPUT_PRESETS, type OutputPreset } from "@ards/timeline";

export function describePreset(preset: OutputPreset): string {
  return `${preset.label} · ${preset.width}×${preset.height} @ ${preset.fps}fps`;
}

export const OUTPUT_FORMATS: string[] = Object.values(OUTPUT_PRESETS).map(describePreset);

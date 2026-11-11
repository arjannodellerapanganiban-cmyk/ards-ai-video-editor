import { describe, expect, it } from "vitest";
import {
  OUTPUT_FORMATS,
  formatBytes,
  formatDuration,
  precheckFile,
  resolutionLabel,
} from "./format.ts";

describe("format helpers", () => {
  it("describes both delivery formats", () => {
    expect(OUTPUT_FORMATS).toEqual([
      "Vertical 9:16 · 1080×1920 @ 30fps",
      "Landscape 16:9 · 1920×1080 @ 30fps",
    ]);
  });
  it("formats sizes, durations and resolutions", () => {
    expect(formatBytes(4 * 1024 ** 3)).toBe("4.0 GB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatDuration(1805)).toBe("30:05");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(resolutionLabel(1080, 1920)).toBe("1080×1920 · 1080p");
    expect(resolutionLabel(3840, 2160)).toBe("3840×2160 · 4K");
  });
  it("pre-checks files before upload", () => {
    const f = (name: string, size: number) => ({ name, size }) as File;
    const ok = ["mp4", "mov"];
    expect(precheckFile(f("IMG_1.MOV", 10), ok, 100)).toBeNull();
    expect(precheckFile(f("a.avi", 10), ok, 100)).toMatch(/Not a supported/);
    expect(precheckFile(f("a.mp4", 1000), ok, 100)).toMatch(/limit/);
  });
});

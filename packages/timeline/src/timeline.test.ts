import { describe, expect, it } from "vitest";
import {
  OUTPUT_PRESETS,
  PLACEHOLDER_BRAND_KIT,
  parseTimeline,
  timelineDuration,
  type TimelineInput,
} from "./index.ts";

const base: TimelineInput = {
  version: 1,
  projectId: "p1",
  clips: [
    { id: "c1", sourceId: "s1", start: 0, end: 5, transitionOut: { type: "fade", duration: 0.5 } },
    { id: "c2", sourceId: "s2", start: 2, end: 7 },
  ],
  brand: PLACEHOLDER_BRAND_KIT,
};

describe("output presets", () => {
  it("defines the two required delivery formats", () => {
    expect(OUTPUT_PRESETS.vertical).toMatchObject({ width: 1080, height: 1920 });
    expect(OUTPUT_PRESETS.landscape).toMatchObject({ width: 1920, height: 1080 });
  });
});

describe("parseTimeline", () => {
  it("accepts a valid timeline and applies defaults", () => {
    const t = parseTimeline(base);
    expect(t.outputs).toEqual(["vertical", "landscape"]);
    expect(t.captions.enabled).toBe(true);
    expect(t.clips[0]?.focusX).toBe(0.5);
  });

  it("rejects a clip whose end is before its start", () => {
    expect(() =>
      parseTimeline({ ...base, clips: [{ id: "x", sourceId: "s", start: 4, end: 2 }] }),
    ).toThrow(/end must be after start/);
  });

  it("rejects an empty clip list", () => {
    expect(() => parseTimeline({ ...base, clips: [] })).toThrow();
  });

  it("rejects unknown output formats", () => {
    expect(() => parseTimeline({ ...base, outputs: ["square"] })).toThrow();
  });
});

describe("timelineDuration", () => {
  it("subtracts overlapping transition time", () => {
    expect(timelineDuration(parseTimeline(base))).toBe(9.5);
  });

  it("does not subtract hard cuts", () => {
    const t = parseTimeline({
      ...base,
      clips: base.clips.map((c) => ({ ...c, transitionOut: { type: "cut", duration: 0 } })),
    });
    expect(timelineDuration(t)).toBe(10);
  });
});

describe("placeholder brand kit", () => {
  it("is clearly marked as a placeholder", () => {
    expect(PLACEHOLDER_BRAND_KIT.isPlaceholder).toBe(true);
  });
});

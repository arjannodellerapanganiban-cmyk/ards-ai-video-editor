import { describe, expect, it } from "vitest";
import { OUTPUT_FORMATS } from "./format.ts";

describe("OUTPUT_FORMATS", () => {
  it("describes both delivery formats", () => {
    expect(OUTPUT_FORMATS).toEqual([
      "Vertical 9:16 · 1080×1920 @ 30fps",
      "Landscape 16:9 · 1920×1080 @ 30fps",
    ]);
  });
});

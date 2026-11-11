import { describe, expect, it } from "vitest";
import { checkFfmpeg, parseListing, parseVersion } from "./ffmpeg.ts";
import { throttledErrorLogger } from "./logger.ts";

describe("throttledErrorLogger", () => {
  it("logs the first error, then at most once per interval with a suppressed count", () => {
    let t = 0;
    const calls: number[] = [];
    const log = throttledErrorLogger(
      (_e, suppressed) => calls.push(suppressed),
      1000,
      () => t,
    );
    for (let i = 0; i < 500; i++) {
      t += 10; // 500 errors over 5 seconds, like a reconnect loop
      log(new Error("ECONNREFUSED"));
    }
    expect(calls.length).toBe(5);
    expect(calls[0]).toBe(0);
    expect(calls[1]).toBe(99);
  });
});

describe("ffmpeg parsing", () => {
  it("parses version strings", () => {
    expect(parseVersion("ffmpeg version 6.1.1-3ubuntu5 Copyright")).toBe("6.1.1-3ubuntu5");
    expect(parseVersion("garbage")).toBe("unknown");
  });

  it("parses encoder and filter listings", () => {
    const listing = [
      " V....D libx264              libx264 H.264",
      " A....D aac                  AAC",
      " TSC xfade             VV->V      Cross fade",
      " ... loudnorm          A->A       EBU R128",
    ].join("\n");
    const names = parseListing(listing);
    expect([...names]).toEqual(["libx264", "aac", "xfade", "loudnorm"]);
  });
});

// Runs against the real binary; CI installs FFmpeg. Set SKIP_FFMPEG_TESTS=1 to skip locally.
describe.skipIf(process.env.SKIP_FFMPEG_TESTS === "1")("ffmpeg installation", () => {
  it("has every encoder and filter the render engine needs", async () => {
    const caps = await checkFfmpeg();
    expect(caps.missingEncoders).toEqual([]);
    expect(caps.missingFilters).toEqual([]);
    expect(caps.ok).toBe(true);
  });
});

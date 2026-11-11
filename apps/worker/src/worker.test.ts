import { describe, expect, it } from "vitest";
import { checkFfmpeg, parseListing, parseVersion } from "./ffmpeg.ts";
import { PIPELINE, QUEUES, redisConnection } from "./queues.ts";

describe("queues", () => {
  it("defines a queue for every pipeline stage", () => {
    for (const stage of PIPELINE) expect(QUEUES[stage]).toBeTruthy();
  });

  it("parses Redis URLs", () => {
    expect(redisConnection("redis://localhost:6379")).toEqual({ host: "localhost", port: 6379 });
    expect(redisConnection("redis://:p%40ss@redis:6380/2")).toEqual({
      host: "redis",
      port: 6380,
      password: "p@ss",
      db: 2,
    });
    expect(() => redisConnection("http://x")).toThrow(/protocol/);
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

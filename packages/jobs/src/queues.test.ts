import { describe, expect, it } from "vitest";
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

import { describe, expect, it } from "vitest";
import { parseRange } from "./range.ts";
import { sanitizeFilename } from "./serialize.ts";
import { createSession, verifySession } from "./session.ts";

const TOKEN = "x".repeat(40);

describe("session cookies", () => {
  it("verifies its own signature until expiry", () => {
    const now = Date.now();
    const s = createSession(TOKEN, now);
    expect(verifySession(TOKEN, s, now)).toBe(true);
    expect(verifySession(TOKEN, s, now + 13 * 3600 * 1000)).toBe(false);
  });
  it("rejects tampering and sessions from another token", () => {
    const s = createSession(TOKEN);
    const [exp, mac] = s.split(".");
    expect(verifySession(TOKEN, `${Number(exp) + 9999}.${mac}`)).toBe(false);
    expect(verifySession("y".repeat(40), s)).toBe(false);
    expect(verifySession(TOKEN, undefined)).toBe(false);
    expect(verifySession(TOKEN, "garbage")).toBe(false);
  });
  it("never contains the token", () => {
    expect(createSession(TOKEN)).not.toContain(TOKEN);
  });
});

describe("parseRange", () => {
  it("parses byte ranges", () => {
    expect(parseRange(undefined, 100)).toBeNull();
    expect(parseRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=50-500", 100)).toEqual({ start: 50, end: 99 });
  });
  it("rejects unsatisfiable or malformed ranges", () => {
    expect(parseRange("bytes=100-", 100)).toBe("invalid");
    expect(parseRange("bytes=5-1", 100)).toBe("invalid");
    expect(parseRange("bytes=0-1,4-5", 100)).toBe("invalid");
    expect(parseRange("items=0-1", 100)).toBe("invalid");
  });
});

describe("sanitizeFilename", () => {
  it("strips paths and control characters", () => {
    expect(sanitizeFilename("../../etc/IMG_0001.MOV")).toBe("IMG_0001.MOV");
    expect(sanitizeFilename("C:\\Users\\me\\clip.mp4")).toBe("clip.mp4");
    expect(sanitizeFilename("a\u0000b\nc.mp4")).toBe("abc.mp4");
    expect(sanitizeFilename("")).toBe("upload");
  });
});

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  createAsset,
  createClient,
  createDb,
  createProject,
  getAsset,
  getProject,
  type DbHandle,
} from "@ards/db";
import { TEST_DATABASE_URL, describeDb, uniqueName } from "@ards/db/testing";
import { createIngestQueue } from "@ards/jobs";
import { sha256File } from "@ards/media";
import { generateFixtures, type FixtureName } from "@ards/media/testing";
import { LocalStorage, assetKeys } from "@ards/storage";
import { UnrecoverableError } from "bullmq";
import { pino } from "pino";
import { afterAll, beforeAll, expect, it } from "vitest";
import { type IngestDeps, processIngest } from "./ingest.ts";
import { createIngestWorker } from "./worker.ts";

const CONFIG = {
  MAX_DURATION_SEC: 1800,
  ALLOWED_VIDEO_CODECS: ["h264", "hevc", "vp8", "vp9", "av1"],
  FFMPEG_PATH: "ffmpeg",
  FFPROBE_PATH: "ffprobe",
};

describeDb("ingest processor (integration)", () => {
  let h: DbHandle;
  let tmp: string;
  let storage: LocalStorage;
  let fixtures: Record<FixtureName, string>;
  let deps: IngestDeps;
  let projectId: string;

  beforeAll(async () => {
    h = createDb(TEST_DATABASE_URL!);
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ards-worker-test-"));
    storage = new LocalStorage(path.join(tmp, "storage"));
    fixtures = await generateFixtures(path.join(tmp, "fixtures"), {
      only: ["iphone-portrait-hevc-hdr.mov", "screen-recording-noaudio.m4v", "not-a-video.mp4"],
    });
    deps = { db: h.db, storage, config: CONFIG, logger: pino({ level: "silent" }) };
    const client = await createClient(h.db, { name: uniqueName("Worker test") });
    projectId = (await createProject(h.db, { clientId: client.id, name: "Ingest" })).id;
  });
  afterAll(async () => {
    await h.close();
    await fs.rm(tmp, { recursive: true, force: true });
  });

  /** Stores a fixture as an original, exactly as the upload API does. */
  async function upload(name: FixtureName) {
    const id = crypto.randomUUID();
    const project = await getProject(h.db, projectId);
    const keys = assetKeys({ clientId: project.clientId, projectId, assetId: id }, name);
    await storage.putFile(fixtures[name], keys.original, { readOnly: true });
    const size = (await fs.stat(fixtures[name])).size;
    await createAsset(h.db, {
      id,
      projectId,
      originalFilename: name,
      originalKey: keys.original,
      sizeBytes: size,
    });
    return { id, keys };
  }

  it("ingests an iPhone HDR portrait clip and preserves the original", async () => {
    const { id, keys } = await upload("iphone-portrait-hevc-hdr.mov");
    const originalHash = await sha256File(storage.resolve(keys.original));

    expect(await processIngest(deps, id, { finalAttempt: true })).toBe("ready");
    const a = await getAsset(h.db, id);
    expect(a).toMatchObject({
      status: "ready",
      progress: 100,
      container: "mov",
      width: 1080,
      height: 1920,
      orientation: "portrait",
      videoCodec: "hevc",
      audioCodec: "aac",
      hasAudio: true,
      isHdr: true,
      deviceMake: "Apple",
      deviceModel: "iPhone 15 Pro",
      sha256: originalHash,
    });
    expect(a.thumbs?.count).toBeGreaterThan(0);
    for (const key of [a.proxyKey, a.posterKey, a.thumbsKey, a.audioKey, a.waveformKey]) {
      expect(key && (await storage.stat(key))).toBeTruthy();
    }
    // Original untouched and read-only
    expect(await sha256File(storage.resolve(keys.original))).toBe(originalHash);
    expect((await fs.stat(storage.resolve(keys.original))).mode & 0o222).toBe(0);

    // Re-running is a no-op
    expect(await processIngest(deps, id, { finalAttempt: true })).toBe("skipped");
  });

  it("handles videos without audio", async () => {
    const { id } = await upload("screen-recording-noaudio.m4v");
    await processIngest(deps, id, { finalAttempt: true });
    const a = await getAsset(h.db, id);
    expect(a).toMatchObject({
      status: "ready",
      container: "m4v",
      hasAudio: false,
      audioKey: null,
      waveformKey: null,
    });
  });

  it("fails invalid files permanently with a clear message", async () => {
    const { id } = await upload("not-a-video.mp4");
    await expect(processIngest(deps, id, { finalAttempt: false })).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    const a = await getAsset(h.db, id);
    expect(a.status).toBe("failed");
    expect(a.errorMessage).toMatch(/could not be read as a video/);
  });

  it("requeues on transient errors and fails on the final attempt", async () => {
    const { id, keys } = await upload("screen-recording-noaudio.m4v");
    await storage.delete(keys.original); // simulate storage being unavailable
    await expect(processIngest(deps, id, { finalAttempt: false })).rejects.toThrow();
    expect((await getAsset(h.db, id)).status).toBe("queued");
    await expect(processIngest(deps, id, { finalAttempt: true })).rejects.toThrow();
    const a = await getAsset(h.db, id);
    expect(a.status).toBe("failed");
    expect(a.errorMessage).toMatch(/^Processing failed/);
  });

  const redisUrl = process.env.TEST_REDIS_URL;
  if (!redisUrl && process.env.REQUIRE_INTEGRATION === "1")
    throw new Error("TEST_REDIS_URL not set");
  it.skipIf(!redisUrl)("processes jobs end-to-end through the Redis queue", async () => {
    const prefix = `test-${Date.now()}`;
    const queue = createIngestQueue(redisUrl!, { prefix });
    const ingest = createIngestWorker(deps, { redisUrl: redisUrl!, concurrency: 1, prefix });
    try {
      const { id } = await upload("screen-recording-noaudio.m4v");
      await queue.enqueue(id);
      for (let i = 0; i < 100 && (await getAsset(h.db, id)).status !== "ready"; i++) {
        await new Promise((r) => setTimeout(r, 200));
      }
      expect((await getAsset(h.db, id)).status).toBe("ready");
    } finally {
      await ingest.close();
      await queue.close();
    }
  });
});

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CreateBucketCommand } from "@aws-sdk/client-s3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LocalStorage, S3Storage, assetKeys, contentTypeFor, type Storage } from "./index.ts";

const ids = { clientId: randomUUID(), projectId: randomUUID(), assetId: randomUUID() };

describe("assetKeys", () => {
  it("partitions keys by client, project and asset", () => {
    const k = assetKeys(ids, "IMG_0042.MOV");
    expect(k.original).toBe(
      `clients/${ids.clientId}/projects/${ids.projectId}/assets/${ids.assetId}/original.mov`,
    );
    expect(k.proxy.endsWith("/derived/proxy.mp4")).toBe(true);
  });

  it("never lets a filename influence the path beyond a safe extension", () => {
    expect(assetKeys(ids, "../../etc/passwd").original.endsWith("/original.bin")).toBe(true);
    expect(assetKeys(ids, "x.mp4/../../a").original.endsWith("/original.bin")).toBe(true);
  });

  it("rejects non-uuid ids", () => {
    expect(() => assetKeys({ ...ids, clientId: "../x" }, "a.mp4")).toThrow(/Invalid clientId/);
  });

  it("maps content types", () => {
    expect(contentTypeFor("a/original.mov")).toBe("video/quicktime");
    expect(contentTypeFor("a/derived/waveform.json")).toBe("application/json");
  });
});

const readAll = async (s: NodeJS.ReadableStream) => {
  const chunks: Buffer[] = [];
  for await (const c of s) chunks.push(Buffer.from(c as Buffer));
  return Buffer.concat(chunks);
};

/** Contract tests every Storage implementation must pass. */
function contract(name: string, make: () => Promise<Storage>) {
  describe(`${name} storage contract`, () => {
    let storage: Storage;
    let tmp: string;
    const k = assetKeys(ids, "clip.mp4");
    const payload = Buffer.from("0123456789".repeat(1000));

    beforeAll(async () => {
      storage = await make();
      tmp = await fs.mkdtemp(path.join(os.tmpdir(), "ards-storage-test-"));
    });
    afterAll(async () => {
      await storage.deletePrefix(`clients/${ids.clientId}`);
      await fs.rm(tmp, { recursive: true, force: true });
    });

    it("stores a file byte-for-byte and moves the source when asked", async () => {
      const src = path.join(tmp, "upload.bin");
      await fs.writeFile(src, payload);
      await storage.putFile(src, k.original, { move: true, readOnly: true });
      await expect(fs.access(src)).rejects.toThrow();
      const stored = await readAll(await storage.createReadStream(k.original));
      expect(createHash("sha256").update(stored).digest("hex")).toBe(
        createHash("sha256").update(payload).digest("hex"),
      );
      expect(await storage.stat(k.original)).toEqual({
        size: payload.length,
        contentType: "video/mp4",
      });
    });

    it("serves byte ranges", async () => {
      const part = await readAll(await storage.createReadStream(k.original, { start: 5, end: 14 }));
      expect(part.toString()).toBe("5678901234");
    });

    it("provides a readable local path", async () => {
      const size = await storage.withLocalFile(k.original, async (p) => (await fs.stat(p)).size);
      expect(size).toBe(payload.length);
    });

    it("stores buffers, reports missing keys and deletes by prefix", async () => {
      await storage.putBuffer(k.waveform, JSON.stringify({ peaks: [0.1] }));
      expect(await storage.stat(k.waveform)).not.toBeNull();
      expect(await storage.stat(k.prefix + "/missing.jpg")).toBeNull();
      await storage.deletePrefix(k.prefix);
      expect(await storage.stat(k.original)).toBeNull();
      expect(await storage.stat(k.waveform)).toBeNull();
    });

    it("rejects unsafe keys", async () => {
      await expect(storage.stat("../escape")).rejects.toThrow(/Unsafe/);
    });
  });
}

contract(
  "local",
  async () => new LocalStorage(await fs.mkdtemp(path.join(os.tmpdir(), "ards-root-"))),
);

// S3 contract runs when an S3-compatible endpoint is provided (CI runs RustFS).
const s3Endpoint = process.env.S3_TEST_ENDPOINT;
if (!s3Endpoint && process.env.REQUIRE_INTEGRATION === "1") {
  throw new Error("REQUIRE_INTEGRATION=1 but S3_TEST_ENDPOINT is not set");
}
if (!s3Endpoint) {
  describe.skip("s3 storage contract (set S3_TEST_ENDPOINT to run)", () => {
    it("skipped", () => {});
  });
} else
  contract("s3", async () => {
    const storage = new S3Storage({
      endpoint: s3Endpoint,
      region: "us-east-1",
      bucket: `ards-test-${Date.now()}`,
      accessKeyId: process.env.S3_TEST_ACCESS_KEY ?? "",
      secretAccessKey: process.env.S3_TEST_SECRET_KEY ?? "",
    });
    await storage.client.send(new CreateBucketCommand({ Bucket: storage.bucket }));
    return storage;
  });

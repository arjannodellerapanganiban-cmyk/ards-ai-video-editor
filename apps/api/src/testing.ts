import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "@ards/config";
import { createDb, type DbHandle } from "@ards/db";
import type { IngestQueue } from "@ards/jobs";
import { LocalStorage } from "@ards/storage";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.ts";

export const TEST_TOKEN = "test-admin-token-0123456789abcdef0123456789";

export interface TestApp {
  app: FastifyInstance;
  baseUrl: string;
  storage: LocalStorage;
  uploadTmpDir: string;
  enqueued: string[];
  db: DbHandle;
  close(): Promise<void>;
}

/** Real HTTP server with real Postgres + local storage; the queue is recorded in memory. */
export async function startTestApp(
  databaseUrl: string,
  env: Record<string, string> = {},
): Promise<TestApp> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ards-api-test-"));
  const config = loadConfig({ NODE_ENV: "test", ADMIN_TOKEN: TEST_TOKEN, ...env });
  const db = createDb(databaseUrl, { max: 4 });
  const storage = new LocalStorage(path.join(root, "storage"));
  const uploadTmpDir = path.join(root, "uploads");
  const enqueued: string[] = [];
  const ingestQueue: IngestQueue = {
    enqueue: async (id) => void enqueued.push(id),
    close: async () => {},
  };
  const app = await buildApp({
    config: { ...config, ADMIN_TOKEN: TEST_TOKEN },
    db: db.db,
    storage,
    ingestQueue,
    uploadTmpDir,
  });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    app,
    baseUrl: `http://127.0.0.1:${port}`,
    storage,
    uploadTmpDir,
    enqueued,
    db,
    async close() {
      await app.close();
      await db.close();
      await fs.rm(root, { recursive: true, force: true });
    },
  };
}

const b64 = (s: string) => Buffer.from(s).toString("base64");

/** Minimal tus 1.0 client used by tests (the browser uses tus-js-client). */
export class TusTestClient {
  constructor(
    private readonly baseUrl: string,
    private readonly headers: Record<string, string> = { Authorization: `Bearer ${TEST_TOKEN}` },
  ) {}

  async create(size: number, metadata: Record<string, string>): Promise<Response> {
    return fetch(`${this.baseUrl}/api/v1/uploads`, {
      method: "POST",
      headers: {
        ...this.headers,
        "Tus-Resumable": "1.0.0",
        "Upload-Length": String(size),
        "Upload-Metadata": Object.entries(metadata)
          .map(([k, v]) => `${k} ${b64(v)}`)
          .join(","),
      },
    });
  }

  url(location: string): string {
    return location.startsWith("http") ? location : `${this.baseUrl}${location}`;
  }

  async patch(location: string, offset: number, chunk: Buffer): Promise<Response> {
    return fetch(this.url(location), {
      method: "PATCH",
      headers: {
        ...this.headers,
        "Tus-Resumable": "1.0.0",
        "Upload-Offset": String(offset),
        "Content-Type": "application/offset+octet-stream",
      },
      body: chunk,
    });
  }

  async offset(location: string): Promise<number> {
    const res = await fetch(this.url(location), {
      method: "HEAD",
      headers: { ...this.headers, "Tus-Resumable": "1.0.0" },
    });
    return Number(res.headers.get("upload-offset"));
  }

  /** Uploads a whole buffer, optionally in several chunks. Returns the final response. */
  async upload(
    data: Buffer,
    metadata: Record<string, string>,
    chunkSize = data.length,
  ): Promise<{ create: Response; final: Response | null }> {
    const create = await this.create(data.length, metadata);
    if (create.status !== 201) return { create, final: null };
    const location = create.headers.get("location")!;
    let offset = 0;
    let final: Response | null = null;
    while (offset < data.length) {
      final = await this.patch(location, offset, data.subarray(offset, offset + chunkSize));
      if (final.status !== 204) break;
      offset = Number(final.headers.get("upload-offset"));
    }
    return { create, final };
  }
}

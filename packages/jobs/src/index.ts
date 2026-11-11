import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { INGEST_JOB_OPTIONS, type IngestJobData, QUEUES, redisConnection } from "./queues.ts";

export * from "./queues.ts";

/**
 * BullMQ 6 needs an explicitly constructed Redis client in ESM.
 * `maxRetriesPerRequest: null` is required for blocking worker connections.
 */
export function createRedisClient(url: string): Redis {
  return new Redis({ ...redisConnection(url), maxRetriesPerRequest: null });
}

/** Producer side of the ingest queue (used by the API). */
export interface IngestQueue {
  enqueue(assetId: string): Promise<void>;
  close(): Promise<void>;
}

export function createIngestQueue(
  redisUrl: string,
  options: { prefix?: string } = {},
): IngestQueue {
  const connection = createRedisClient(redisUrl);
  const queue = new Queue<IngestJobData>(QUEUES.ingest, {
    connection,
    ...(options.prefix ? { prefix: options.prefix } : {}),
  });
  return {
    async enqueue(assetId) {
      // One job per asset; a retry replaces the previous (finished) job.
      const existing = await queue.getJob(assetId);
      if (existing && !(await existing.isActive())) await existing.remove();
      await queue.add("ingest", { assetId }, { ...INGEST_JOB_OPTIONS, jobId: assetId });
    },
    async close() {
      await queue.close();
      await connection.quit();
    },
  };
}

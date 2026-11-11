/** Job queues for the media pipeline. Processors are implemented in later phases. */
export const QUEUES = {
  ingest: "media-ingest",
  analyze: "media-analyze",
  plan: "edit-plan",
  render: "media-render",
} as const;

export type QueueKey = keyof typeof QUEUES;
export type QueueName = (typeof QUEUES)[QueueKey];

/** Pipeline order: upload → ingest → analyze → plan → (human review) → render. */
export const PIPELINE: readonly QueueKey[] = ["ingest", "analyze", "plan", "render"];

export function redisConnection(url: string): {
  host: string;
  port: number;
  password?: string;
  db?: number;
} {
  const parsed = new URL(url);
  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
    throw new Error(`Unsupported Redis URL protocol: ${parsed.protocol}`);
  }
  const db = parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : undefined;
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(db !== undefined && !Number.isNaN(db) ? { db } : {}),
  };
}

export interface IngestJobData {
  assetId: string;
}

export const INGEST_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 10_000 },
  removeOnComplete: { count: 1000 },
  removeOnFail: { count: 5000 },
} as const;

import { type IngestJobData, QUEUES, createRedisClient } from "@ards/jobs";
import { Worker } from "bullmq";
import { type IngestDeps, processIngest } from "./ingest.ts";
import { throttledErrorLogger } from "./logger.ts";

export interface IngestWorker {
  worker: Worker<IngestJobData>;
  /** Waits for the current job to finish, then closes connections. */
  close(): Promise<void>;
}

export function createIngestWorker(
  deps: IngestDeps,
  options: { redisUrl: string; concurrency: number; prefix?: string },
): IngestWorker {
  const connection = createRedisClient(options.redisUrl);
  const logConnectionError = throttledErrorLogger((err, suppressed) =>
    deps.logger.error({ err, suppressed }, "queue connection error"),
  );
  connection.on("error", logConnectionError);

  const worker = new Worker<IngestJobData>(
    QUEUES.ingest,
    async (job) =>
      processIngest(deps, job.data.assetId, {
        finalAttempt: job.attemptsMade + 1 >= (job.opts.attempts ?? 1),
      }),
    {
      connection,
      concurrency: options.concurrency,
      ...(options.prefix ? { prefix: options.prefix } : {}),
    },
  );
  worker.on("error", logConnectionError);
  worker.on("failed", (job, err) =>
    deps.logger.warn({ assetId: job?.data.assetId, err: err.message }, "ingest job failed"),
  );
  return {
    worker,
    async close() {
      if (connection.status !== "ready") {
        // Redis unreachable: nothing can be finished cleanly, so don't wait.
        connection.disconnect();
        await worker.close(true);
        return;
      }
      await worker.close();
      await connection.quit().catch(() => connection.disconnect());
    },
  };
}

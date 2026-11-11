/* eslint-disable no-console -- structured logging is added in Phase 1 */
import { createPlanner } from "@ards/ai";
import { loadConfig } from "@ards/config";
import { Worker } from "bullmq";
import { checkFfmpeg } from "./ffmpeg.ts";
import { QUEUES, redisConnection } from "./queues.ts";

const config = loadConfig();

const caps = await checkFfmpeg(config.FFMPEG_PATH);
if (!caps.ok) {
  console.error("FFmpeg is missing required capabilities", caps);
  process.exit(1);
}
const planner = createPlanner({
  provider: config.AI_PROVIDER,
  apiKey: config.ANTHROPIC_API_KEY,
  model: config.ANTHROPIC_MODEL,
});
console.log(`ards-worker: ffmpeg ${caps.version}, planner=${planner.name}`);

const connection = redisConnection(config.REDIS_URL);

// Phase 0: processors are placeholders that fail loudly until implemented.
const workers = Object.values(QUEUES).map(
  (name) =>
    new Worker(
      name,
      async (job) => {
        throw new Error(`No processor for ${name} job ${job.id} yet (Phase 1+)`);
      },
      { connection, concurrency: 1 },
    ),
);

console.log(`ards-worker: listening on ${workers.length} queues`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void Promise.all(workers.map((w) => w.close())).then(() => process.exit(0));
  });
}

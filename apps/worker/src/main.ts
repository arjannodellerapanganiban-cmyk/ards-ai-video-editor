import { loadConfig, redactConfig, resolveFromRoot } from "@ards/config";
import { createDb } from "@ards/db";
import { createStorage } from "@ards/storage";
import { checkFfmpeg } from "./ffmpeg.ts";
import { createLogger } from "./logger.ts";
import { createIngestWorker } from "./worker.ts";

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
logger.info({ config: redactConfig(config) }, "starting ards-worker");

const caps = await checkFfmpeg(config.FFMPEG_PATH);
if (!caps.ok) {
  logger.fatal({ caps }, "FFmpeg is missing required capabilities");
  process.exit(1);
}

const { db, close } = createDb(config.DATABASE_URL, { max: 4 });
const storage = createStorage({
  ...config,
  STORAGE_LOCAL_DIR: resolveFromRoot(config.STORAGE_LOCAL_DIR),
});
const ingest = createIngestWorker(
  { db, storage, config, logger },
  { redisUrl: config.REDIS_URL, concurrency: config.INGEST_CONCURRENCY },
);
logger.info(
  { ffmpeg: caps.version, storage: storage.driver, concurrency: config.INGEST_CONCURRENCY },
  "worker listening for ingest jobs",
);

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    logger.info("shutting down (finishing current job)");
    // Don't hang forever if Redis is unreachable during shutdown.
    setTimeout(() => process.exit(1), 30_000).unref();
    void ingest
      .close()
      .then(close)
      .then(() => process.exit(0));
  });
}

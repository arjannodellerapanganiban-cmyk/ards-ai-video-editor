import { loadConfig, redactConfig, resolveFromRoot } from "@ards/config";
import { createDb, runMigrations } from "@ards/db";
import { createIngestQueue } from "@ards/jobs";
import { createStorage } from "@ards/storage";
import { buildApp } from "./app.ts";

const config = loadConfig();
if (!config.ADMIN_TOKEN) {
  // eslint-disable-next-line no-console -- logger not created yet
  console.error(
    "ADMIN_TOKEN is not set. Generate one with `openssl rand -hex 32` and add it to .env.",
  );
  process.exit(1);
}

await runMigrations(config.DATABASE_URL);
const { db, close: closeDb } = createDb(config.DATABASE_URL);
const ingestQueue = createIngestQueue(config.REDIS_URL);
const app = await buildApp({
  config: { ...config, ADMIN_TOKEN: config.ADMIN_TOKEN },
  db,
  storage: createStorage({
    ...config,
    STORAGE_LOCAL_DIR: resolveFromRoot(config.STORAGE_LOCAL_DIR),
  }),
  ingestQueue,
  uploadTmpDir: resolveFromRoot(config.UPLOAD_TMP_DIR),
});
app.log.info({ config: redactConfig(config) }, "starting ards-api");

try {
  await app.listen({ port: config.API_PORT, host: "127.0.0.1" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(1), 10_000).unref();
    void app
      .close()
      .then(() => Promise.allSettled([ingestQueue.close(), closeDb()]))
      .then(() => process.exit(0));
  });
}

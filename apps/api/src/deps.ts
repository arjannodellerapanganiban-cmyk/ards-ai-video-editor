import type { AppConfig } from "@ards/config";
import type { Database } from "@ards/db";
import type { IngestQueue } from "@ards/jobs";
import type { Storage } from "@ards/storage";

export interface AppDeps {
  config: AppConfig & { ADMIN_TOKEN: string };
  db: Database;
  storage: Storage;
  ingestQueue: IngestQueue;
  /** Absolute directory for in-progress resumable uploads. */
  uploadTmpDir: string;
}

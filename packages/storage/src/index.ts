import { LocalStorage } from "./local.ts";
import { S3Storage } from "./s3.ts";
import type { Storage } from "./types.ts";

export * from "./keys.ts";
export * from "./local.ts";
export * from "./s3.ts";
export * from "./types.ts";

export interface StorageConfig {
  STORAGE_DRIVER: "local" | "s3";
  /** Must already be absolute (see resolveFromRoot in @ards/config). */
  STORAGE_LOCAL_DIR: string;
  S3_ENDPOINT?: string | undefined;
  S3_REGION: string;
  S3_BUCKET: string;
  S3_ACCESS_KEY?: string | undefined;
  S3_SECRET_KEY?: string | undefined;
}

export function createStorage(config: StorageConfig): Storage {
  if (config.STORAGE_DRIVER === "local") return new LocalStorage(config.STORAGE_LOCAL_DIR);
  return new S3Storage({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    bucket: config.S3_BUCKET,
    accessKeyId: config.S3_ACCESS_KEY ?? "",
    secretAccessKey: config.S3_SECRET_KEY ?? "",
  });
}

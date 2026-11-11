import type { Readable } from "node:stream";

export interface ObjectInfo {
  size: number;
  contentType: string;
}

/** Inclusive byte range, as in HTTP Range headers. */
export interface ByteRange {
  start: number;
  end: number;
}

export interface PutOptions {
  contentType?: string;
  /** Remove the local source after storing (local driver: atomic rename). */
  move?: boolean;
  /** Store as read-only where the backend supports it (used for originals). */
  readOnly?: boolean;
}

/**
 * Object storage used for originals and derived media. Keys are `/`-separated
 * relative paths (see `assetKeys`). Implementations: local disk and S3.
 */
export interface Storage {
  readonly driver: "local" | "s3";
  putFile(localPath: string, key: string, options?: PutOptions): Promise<void>;
  putBuffer(key: string, data: Buffer | string, contentType?: string): Promise<void>;
  stat(key: string): Promise<ObjectInfo | null>;
  createReadStream(key: string, range?: ByteRange): Promise<Readable>;
  /** Gives `fn` a local path it may READ (never write); temp copies are cleaned up. */
  withLocalFile<T>(key: string, fn: (path: string) => Promise<T>): Promise<T>;
  delete(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
}

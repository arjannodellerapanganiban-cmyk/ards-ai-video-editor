import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { assertSafeKey, contentTypeFor } from "./keys.ts";
import type { ByteRange, ObjectInfo, PutOptions, Storage } from "./types.ts";

export class LocalStorage implements Storage {
  readonly driver = "local" as const;
  private readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  /** Absolute path for a key, guaranteed to stay inside the root. */
  resolve(key: string): string {
    assertSafeKey(key);
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error(`Key escapes storage root: ${key}`);
    return full;
  }

  async putFile(localPath: string, key: string, options: PutOptions = {}): Promise<void> {
    const dest = this.resolve(key);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.partial-${process.pid}-${Date.now()}`;
    if (options.move) {
      try {
        await fs.rename(localPath, tmp);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
        await fs.copyFile(localPath, tmp);
        await fs.unlink(localPath);
      }
    } else {
      await fs.copyFile(localPath, tmp);
    }
    if (options.readOnly) await fs.chmod(tmp, 0o444);
    await fs.rename(tmp, dest); // atomic: readers never see a half-written file
  }

  async putBuffer(key: string, data: Buffer | string): Promise<void> {
    const dest = this.resolve(key);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.partial-${process.pid}-${Date.now()}`;
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, dest);
  }

  async stat(key: string): Promise<ObjectInfo | null> {
    try {
      const s = await fs.stat(this.resolve(key));
      return s.isFile() ? { size: s.size, contentType: contentTypeFor(key) } : null;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async createReadStream(key: string, range?: ByteRange): Promise<Readable> {
    const file = this.resolve(key);
    await fs.access(file);
    return createReadStream(file, range ? { start: range.start, end: range.end } : {});
  }

  async withLocalFile<T>(key: string, fn: (p: string) => Promise<T>): Promise<T> {
    const file = this.resolve(key);
    await fs.access(file);
    return fn(file);
  }

  async delete(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }

  async deletePrefix(prefix: string): Promise<void> {
    await fs.rm(this.resolve(prefix), { recursive: true, force: true });
  }
}

import path from "node:path";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Rejects keys that could escape the storage root or are malformed. */
export function assertSafeKey(key: string): void {
  if (
    !key ||
    key.startsWith("/") ||
    key.includes("\\") ||
    key.includes("\0") ||
    key.split("/").some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new Error(`Unsafe storage key: ${JSON.stringify(key)}`);
  }
}

/** Lower-cased extension without dot, restricted to safe characters. */
export function safeExtension(filename: string): string {
  const ext = path.extname(filename).slice(1).toLowerCase();
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : "bin";
}

export interface AssetKeys {
  prefix: string;
  original: string;
  proxy: string;
  poster: string;
  thumbs: string;
  audio: string;
  waveform: string;
}

/** Storage layout. Partitioned by client so each client's media stays separate. */
export function assetKeys(
  ids: { clientId: string; projectId: string; assetId: string },
  originalFilename: string,
): AssetKeys {
  for (const [name, id] of Object.entries(ids)) {
    if (!UUID.test(id)) throw new Error(`Invalid ${name}: ${id}`);
  }
  const prefix = `clients/${ids.clientId}/projects/${ids.projectId}/assets/${ids.assetId}`;
  return {
    prefix,
    original: `${prefix}/original.${safeExtension(originalFilename)}`,
    proxy: `${prefix}/derived/proxy.mp4`,
    poster: `${prefix}/derived/poster.jpg`,
    thumbs: `${prefix}/derived/thumbs.jpg`,
    audio: `${prefix}/derived/audio.m4a`,
    waveform: `${prefix}/derived/waveform.json`,
  };
}

const MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  webm: "video/webm",
  m4a: "audio/mp4",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  json: "application/json",
};

export function contentTypeFor(key: string): string {
  return MIME[safeExtension(key)] ?? "application/octet-stream";
}

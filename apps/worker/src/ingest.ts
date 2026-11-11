import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AppConfig } from "@ards/config";
import {
  type Database,
  NotFoundError,
  getAsset,
  markAssetFailed,
  markAssetProcessing,
  setAssetProgress,
  updateAsset,
} from "@ards/db";
import {
  type MediaInfo,
  MediaRejectedError,
  extensionOf,
  ingestVideo,
  orientationOf,
} from "@ards/media";
import { type Storage, assetKeys } from "@ards/storage";
import { UnrecoverableError } from "bullmq";
import type { Logger } from "pino";

export interface IngestDeps {
  db: Database;
  storage: Storage;
  config: Pick<
    AppConfig,
    "MAX_DURATION_SEC" | "ALLOWED_VIDEO_CODECS" | "FFMPEG_PATH" | "FFPROBE_PATH"
  >;
  logger: Logger;
}

export function containerLabel(info: MediaInfo, filename: string): string {
  if (info.family === "matroska") return extensionOf(filename) === "webm" ? "webm" : "mkv";
  if (info.majorBrand?.trim() === "qt") return "mov";
  return extensionOf(filename) === "m4v" ? "m4v" : "mp4";
}

/**
 * Ingests one uploaded asset: reads the original (never modifies it), writes
 * derived files to storage and records metadata. Invalid media fails
 * permanently; other errors are retried by the queue.
 */
export async function processIngest(
  deps: IngestDeps,
  assetId: string,
  options: { finalAttempt: boolean; signal?: AbortSignal },
): Promise<"ready" | "skipped"> {
  const { db, storage, config, logger } = deps;
  let asset;
  try {
    asset = await getAsset(db, assetId);
  } catch (err) {
    if (err instanceof NotFoundError) throw new UnrecoverableError(err.message);
    throw err;
  }
  if (asset.status === "ready") return "skipped";

  await markAssetProcessing(db, assetId);
  const keys = assetKeys(
    { clientId: asset.clientId, projectId: asset.projectId, assetId },
    asset.originalFilename,
  );
  const work = await fs.mkdtemp(path.join(os.tmpdir(), `ards-ingest-`));

  // Throttle DB progress writes to about one per second.
  let lastValue = 0;
  let lastAt = 0;
  const onProgress = (p: number) => {
    const now = Date.now();
    if (p - lastValue >= 2 && now - lastAt >= 1000) {
      lastValue = p;
      lastAt = now;
      setAssetProgress(db, assetId, p).catch((err: unknown) =>
        logger.warn({ err, assetId }, "progress update failed"),
      );
    }
  };

  try {
    const result = await storage.withLocalFile(asset.originalKey, (input) =>
      ingestVideo(input, work, {
        filename: asset.originalFilename,
        limits: {
          maxDurationSec: config.MAX_DURATION_SEC,
          allowedVideoCodecs: config.ALLOWED_VIDEO_CODECS,
        },
        ffmpegPath: config.FFMPEG_PATH,
        ffprobePath: config.FFPROBE_PATH,
        onProgress,
        ...(options.signal ? { signal: options.signal } : {}),
      }),
    );

    await storage.putFile(result.files.proxy, keys.proxy, { move: true });
    await storage.putFile(result.files.poster, keys.poster, { move: true });
    await storage.putFile(result.files.thumbs, keys.thumbs, { move: true });
    if (result.files.audio) await storage.putFile(result.files.audio, keys.audio, { move: true });
    if (result.files.waveform)
      await storage.putFile(result.files.waveform, keys.waveform, { move: true });

    const { info } = result;
    const video = info.video!;
    await updateAsset(db, assetId, {
      status: "ready",
      progress: 100,
      errorMessage: null,
      readyAt: new Date(),
      sha256: result.sha256,
      container: containerLabel(info, asset.originalFilename),
      durationSec: info.durationSec,
      width: video.width,
      height: video.height,
      fps: video.avgFps ?? video.fps,
      rotation: video.rotation,
      orientation: orientationOf(video),
      videoCodec: video.codec,
      audioCodec: info.audio?.codec ?? null,
      hasAudio: info.audio !== null,
      isHdr: video.hdr !== null,
      deviceMake: info.device?.make ?? null,
      deviceModel: info.device?.model ?? null,
      probe: info,
      proxyKey: keys.proxy,
      posterKey: keys.poster,
      thumbsKey: keys.thumbs,
      thumbs: result.thumbs,
      audioKey: result.files.audio ? keys.audio : null,
      waveformKey: result.files.waveform ? keys.waveform : null,
    });
    logger.info({ assetId, durationSec: info.durationSec }, "asset ready");
    return "ready";
  } catch (err) {
    if (err instanceof MediaRejectedError) {
      await markAssetFailed(db, assetId, err.message);
      throw new UnrecoverableError(err.message);
    }
    const message = err instanceof Error ? err.message : String(err);
    if (options.finalAttempt) {
      await markAssetFailed(db, assetId, `Processing failed: ${message}`);
    } else {
      await updateAsset(db, assetId, {
        status: "queued",
        errorMessage: `Processing attempt failed and will be retried: ${message}`,
      });
    }
    throw err;
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}

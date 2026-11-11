import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createAsset, getProject, NotFoundError } from "@ards/db";
import { ACCEPTED_EXTENSIONS, isAcceptedFilename, probeMedia, validateMedia } from "@ards/media";
import { assetKeys } from "@ards/storage";
import { FileStore } from "@tus/file-store";
import { Server, type Upload } from "@tus/server";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AppDeps } from "../deps.ts";
import { sanitizeFilename } from "../serialize.ts";

export const UPLOAD_PATH = "/api/v1/uploads";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCEPTED = Object.keys(ACCEPTED_EXTENSIONS)
  .map((e) => e.toUpperCase())
  .join(", ");

/** Error shape understood by @tus/server: sent to the client as-is. */
const reject = (status_code: number, body: string) => ({ status_code, body });

/**
 * Resumable uploads (tus protocol). Chunks are written to UPLOAD_TMP_DIR; when
 * complete, the file's real contents are validated with ffprobe, then it is
 * moved into storage as the read-only original and an ingest job is queued.
 */
export function createUploadServer(deps: AppDeps): Server {
  const { config, db, storage, ingestQueue, uploadTmpDir } = deps;
  const limits = {
    maxDurationSec: config.MAX_DURATION_SEC,
    allowedVideoCodecs: config.ALLOWED_VIDEO_CODECS,
  };

  const discard = async (upload: Upload) => {
    await fs.rm(path.join(uploadTmpDir, upload.id), { force: true });
    await fs.rm(path.join(uploadTmpDir, `${upload.id}.json`), { force: true });
  };

  return new Server({
    path: UPLOAD_PATH,
    datastore: new FileStore({
      directory: uploadTmpDir,
      expirationPeriodInMilliseconds: 24 * 60 * 60 * 1000,
    }),
    maxSize: config.MAX_UPLOAD_BYTES,
    relativeLocation: true,
    exposedHeaders: ["Ards-Asset-Id"],

    async onUploadCreate(_req, upload) {
      const md = upload.metadata ?? {};
      const filename = sanitizeFilename(md.filename ?? "");
      if (!isAcceptedFilename(filename)) {
        throw reject(415, `Only ${ACCEPTED} files are accepted.`);
      }
      if (upload.size === undefined) throw reject(400, "Upload length is required.");
      const projectId = md.projectId ?? "";
      if (!UUID.test(projectId)) throw reject(400, "A valid projectId is required.");
      try {
        await getProject(db, projectId);
      } catch (err) {
        if (err instanceof NotFoundError) throw reject(404, "Project not found.");
        throw err;
      }
      return { metadata: { ...md, filename, projectId } };
    },

    async onUploadFinish(_req, upload) {
      const md = upload.metadata ?? {};
      const filename = md.filename ?? "upload";
      const projectId = md.projectId ?? "";
      const tmpPath = path.join(uploadTmpDir, upload.id);

      // Validate actual contents, not the extension.
      let problems: string[];
      try {
        problems = validateMedia(await probeMedia(tmpPath, config.FFPROBE_PATH), filename, limits);
      } catch {
        problems = ["This file could not be read as a video; it may be damaged."];
      }
      if (problems.length > 0) {
        await discard(upload);
        throw reject(422, problems.join(" "));
      }

      const project = await getProject(db, projectId);
      const assetId = randomUUID();
      const keys = assetKeys({ clientId: project.clientId, projectId, assetId }, filename);
      await storage.putFile(tmpPath, keys.original, {
        move: true,
        readOnly: true,
        ...(md.filetype ? { contentType: md.filetype } : {}),
      });
      await discard(upload); // removes the leftover .json metadata
      await createAsset(db, {
        id: assetId,
        projectId,
        originalFilename: filename,
        originalKey: keys.original,
        sizeBytes: upload.size ?? 0,
        contentType: md.filetype ?? null,
      });
      // If Redis is briefly unavailable the asset stays "queued" and can be retried.
      await ingestQueue.enqueue(assetId).catch(() => undefined);
      return { headers: { "Ards-Asset-Id": assetId } };
    },

    onResponseError(_req, err) {
      if ("status_code" in err) return err;
      return { status_code: 500, body: "Upload failed on the server. Please retry." };
    },
  });
}

export async function registerUploadRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  await fs.mkdir(deps.uploadTmpDir, { recursive: true });
  const tus = createUploadServer(deps);

  // Let tus read the raw request body itself.
  app.addContentTypeParser("application/offset+octet-stream", (_req, _payload, done) => done(null));

  const handler = async (req: FastifyRequest, reply: FastifyReply) => {
    reply.hijack();
    await tus.handle(req.raw, reply.raw);
  };
  app.all(UPLOAD_PATH, handler);
  app.all(`${UPLOAD_PATH}/*`, handler);

  // Remove abandoned partial uploads (older than 24 h) every hour.
  const timer = setInterval(() => void tus.cleanUpExpiredUploads().catch(() => 0), 60 * 60 * 1000);
  timer.unref();
  app.addHook("onClose", async () => clearInterval(timer));
}

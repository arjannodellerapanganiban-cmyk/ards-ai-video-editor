import { deleteAssetRow, getAsset, updateAsset } from "@ards/db";
import { assetKeys } from "@ards/storage";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDeps } from "../deps.ts";
import { parseRange } from "../range.ts";
import { type AssetFileKind, serializeAsset } from "../serialize.ts";

const KINDS = ["original", "proxy", "poster", "thumbs", "audio", "waveform"] as const;

export async function registerAssetRoutes(app: FastifyInstance, deps: AppDeps): Promise<void> {
  const { db, storage, ingestQueue } = deps;

  app.get("/api/v1/assets/:assetId", async (req) => {
    const { assetId } = z.object({ assetId: z.uuid() }).parse(req.params);
    return serializeAsset(await getAsset(db, assetId));
  });

  /** Re-queue a failed (or stuck queued) asset. */
  app.post("/api/v1/assets/:assetId/retry", async (req, reply) => {
    const { assetId } = z.object({ assetId: z.uuid() }).parse(req.params);
    const asset = await getAsset(db, assetId);
    if (asset.status !== "failed" && asset.status !== "queued") {
      return reply.code(409).send({ error: "conflict", message: `Asset is ${asset.status}.` });
    }
    await updateAsset(db, assetId, { status: "queued", progress: 0, errorMessage: null });
    await ingestQueue.enqueue(assetId);
    return reply.code(202).send(serializeAsset(await getAsset(db, assetId)));
  });

  /** Deletes the asset and ALL its files (original + derived). */
  app.delete("/api/v1/assets/:assetId", async (req, reply) => {
    const { assetId } = z.object({ assetId: z.uuid() }).parse(req.params);
    const asset = await getAsset(db, assetId);
    if (asset.status === "processing") {
      return reply
        .code(409)
        .send({ error: "conflict", message: "Wait until processing finishes." });
    }
    const keys = assetKeys(
      { clientId: asset.clientId, projectId: asset.projectId, assetId },
      asset.originalFilename,
    );
    await storage.deletePrefix(keys.prefix);
    await deleteAssetRow(db, assetId);
    return reply.code(204).send();
  });

  app.get("/api/v1/assets/:assetId/files/:kind", async (req, reply) => {
    const { assetId, kind } = z
      .object({ assetId: z.uuid(), kind: z.enum(KINDS) })
      .parse(req.params);
    const asset = await getAsset(db, assetId);
    const key = keyFor(asset, kind);
    const info = key ? await storage.stat(key) : null;
    if (!key || !info)
      return reply.code(404).send({ error: "not_found", message: "File not available." });

    const range = parseRange(req.headers.range, info.size);
    if (range === "invalid") {
      return reply.code(416).header("Content-Range", `bytes */${info.size}`).send();
    }
    reply
      .header("Accept-Ranges", "bytes")
      .header("Content-Type", info.contentType)
      .header("Cache-Control", "private, max-age=3600")
      .header("X-Content-Type-Options", "nosniff");
    if (kind === "original") {
      const name = asset.originalFilename;
      reply.header(
        "Content-Disposition",
        `attachment; filename="${name.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      );
    }
    if (range) {
      reply
        .code(206)
        .header("Content-Range", `bytes ${range.start}-${range.end}/${info.size}`)
        .header("Content-Length", range.end - range.start + 1);
      return reply.send(await storage.createReadStream(key, range));
    }
    reply.header("Content-Length", info.size);
    return reply.send(await storage.createReadStream(key));
  });
}

function keyFor(
  a: {
    originalKey: string;
    proxyKey: string | null;
    posterKey: string | null;
    thumbsKey: string | null;
    audioKey: string | null;
    waveformKey: string | null;
  },
  kind: AssetFileKind,
): string | null {
  switch (kind) {
    case "original":
      return a.originalKey;
    case "proxy":
      return a.proxyKey;
    case "poster":
      return a.posterKey;
    case "thumbs":
      return a.thumbsKey;
    case "audio":
      return a.audioKey;
    case "waveform":
      return a.waveformKey;
  }
}

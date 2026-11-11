import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { ConflictError, NotFoundError } from "@ards/db";
import { ACCEPTED_EXTENSIONS } from "@ards/media";
import { OUTPUT_PRESETS, PLACEHOLDER_BRAND_KIT } from "@ards/timeline";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { registerAuth } from "./auth.ts";
import type { AppDeps } from "./deps.ts";
import { registerAssetRoutes } from "./routes/assets.ts";
import { registerCatalogRoutes } from "./routes/catalog.ts";
import { registerUploadRoutes } from "./routes/uploads.ts";

export const SERVICE_NAME = "ards-api";
export const API_VERSION = "0.1.0";

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config } = deps;
  const app = Fastify({
    logger:
      config.NODE_ENV === "test"
        ? false
        : {
            level: config.LOG_LEVEL,
            redact: [
              "req.headers.authorization",
              "req.headers.cookie",
              "res.headers['set-cookie']",
            ],
          },
    // Behind the Next.js proxy in dev; trust only loopback.
    trustProxy: "127.0.0.1",
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      // Invalid ids in the URL are reported as "not found".
      const isParam = err.issues.some((i) => /Id$/.test(String(i.path[0])));
      return isParam && req.method === "GET"
        ? reply.code(404).send({ error: "not_found", message: "Not found." })
        : reply.code(400).send({
            error: "invalid_request",
            message: err.issues[0]?.message,
            issues: err.issues,
          });
    }
    if (err instanceof NotFoundError)
      return reply.code(404).send({ error: "not_found", message: err.message });
    if (err instanceof ConflictError)
      return reply.code(409).send({ error: "conflict", message: err.message });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error(err);
    return reply.code(status).send({
      error: status === 429 ? "rate_limited" : "error",
      message: status >= 500 ? "Internal server error." : (err as Error).message,
    });
  });

  app.get("/health", async () => ({
    status: "ok",
    service: SERVICE_NAME,
    version: API_VERSION,
    time: new Date().toISOString(),
  }));

  /** Public, non-secret platform metadata consumed by the web app. */
  app.get("/api/v1/meta", async () => ({
    outputs: Object.values(OUTPUT_PRESETS),
    ai: { provider: config.AI_PROVIDER, enabled: config.AI_PROVIDER !== "none" },
    brand: { name: PLACEHOLDER_BRAND_KIT.name, isPlaceholder: PLACEHOLDER_BRAND_KIT.isPlaceholder },
    uploads: {
      maxBytes: config.MAX_UPLOAD_BYTES,
      maxDurationSec: config.MAX_DURATION_SEC,
      acceptedExtensions: Object.keys(ACCEPTED_EXTENSIONS),
      videoCodecs: config.ALLOWED_VIDEO_CODECS,
    },
  }));

  await registerAuth(app, deps);
  await registerCatalogRoutes(app, deps);
  await registerAssetRoutes(app, deps);
  await registerUploadRoutes(app, deps);
  return app;
}

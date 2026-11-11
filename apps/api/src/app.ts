import cors from "@fastify/cors";
import type { AppConfig } from "@ards/config";
import { OUTPUT_PRESETS, PLACEHOLDER_BRAND_KIT } from "@ards/timeline";
import Fastify, { type FastifyInstance } from "fastify";

export const SERVICE_NAME = "ards-api";
export const API_VERSION = "0.0.0";

export async function buildApp(config: AppConfig): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      config.NODE_ENV === "test"
        ? false
        : {
            level: config.LOG_LEVEL,
            // Defence in depth: never log auth headers.
            redact: ["req.headers.authorization", "req.headers.cookie"],
          },
  });

  await app.register(cors, { origin: config.NODE_ENV === "production" ? false : true });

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
  }));

  return app;
}

import { loadConfig } from "@ards/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.ts";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp(loadConfig({ NODE_ENV: "test" }));
});

afterAll(async () => {
  await app.close();
});

describe("api", () => {
  it("GET /health returns ok", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "ok", service: "ards-api" });
  });

  it("GET /api/v1/meta lists both output formats and reports AI disabled by default", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v1/meta" });
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      outputs: { width: number; height: number }[];
      ai: { enabled: boolean };
      brand: { isPlaceholder: boolean };
    }>();
    expect(body.outputs.map((o) => `${o.width}x${o.height}`)).toEqual(["1080x1920", "1920x1080"]);
    expect(body.ai.enabled).toBe(false);
    expect(body.brand.isPlaceholder).toBe(true);
  });

  it("never exposes secrets in metadata", async () => {
    const secretApp = await buildApp(
      loadConfig({
        NODE_ENV: "test",
        AI_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "sk-do-not-leak",
      }),
    );
    const res = await secretApp.inject({ method: "GET", url: "/api/v1/meta" });
    expect(res.body).not.toContain("sk-do-not-leak");
    await secretApp.close();
  });

  it("returns 404 for unknown routes", async () => {
    const res = await app.inject({ method: "GET", url: "/nope" });
    expect(res.statusCode).toBe(404);
  });
});

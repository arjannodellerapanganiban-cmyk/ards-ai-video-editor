import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppDeps } from "./deps.ts";
import {
  SESSION_COOKIE,
  SESSION_TTL_SEC,
  createSession,
  safeEqual,
  verifySession,
} from "./session.ts";

const PUBLIC_ROUTES = new Set([
  "GET /health",
  "GET /api/v1/meta",
  "POST /api/v1/auth/login",
  "POST /api/v1/auth/logout",
  "GET /api/v1/auth/session",
]);

export function isAuthenticated(req: FastifyRequest, adminToken: string): boolean {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ") && safeEqual(header.slice(7), adminToken)) return true;
  return verifySession(adminToken, req.cookies[SESSION_COOKIE]);
}

export async function registerAuth(app: FastifyInstance, deps: AppDeps): Promise<void> {
  const token = deps.config.ADMIN_TOKEN;
  const secure = deps.config.NODE_ENV === "production";

  app.addHook("onRequest", async (req, reply) => {
    const route = `${req.method} ${req.routeOptions.url ?? req.url.split("?")[0]}`;
    if (PUBLIC_ROUTES.has(route) || !req.url.startsWith("/api/")) return;
    if (!isAuthenticated(req, token)) {
      await reply.code(401).send({ error: "unauthorized", message: "Please sign in." });
    }
  });

  app.post(
    "/api/v1/auth/login",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const body = z.object({ token: z.string().min(1).max(512) }).safeParse(req.body);
      if (!body.success || !safeEqual(body.data.token, token)) {
        req.log.warn({ ip: req.ip }, "failed sign-in attempt");
        return reply.code(401).send({ error: "unauthorized", message: "Incorrect access token." });
      }
      reply.setCookie(SESSION_COOKIE, createSession(token), {
        httpOnly: true,
        sameSite: "lax",
        secure,
        path: "/",
        maxAge: SESSION_TTL_SEC,
      });
      return { authenticated: true };
    },
  );

  app.post("/api/v1/auth/logout", async (_req, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { authenticated: false };
  });

  app.get("/api/v1/auth/session", async (req) => ({ authenticated: isAuthenticated(req, token) }));
}

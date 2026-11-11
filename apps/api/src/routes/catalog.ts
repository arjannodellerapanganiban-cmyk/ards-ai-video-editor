import {
  createClient,
  createProject,
  getClient,
  getProject,
  listAssets,
  listClients,
  listProjects,
} from "@ards/db";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppDeps } from "../deps.ts";
import { serializeAsset } from "../serialize.ts";

export const idParam = (name: string) => z.object({ [name]: z.uuid() });

export async function registerCatalogRoutes(app: FastifyInstance, { db }: AppDeps): Promise<void> {
  app.get("/api/v1/clients", async () => ({ clients: await listClients(db) }));

  app.post("/api/v1/clients", async (req, reply) => {
    const body = z.object({ name: z.string().trim().min(1).max(100) }).parse(req.body);
    return reply.code(201).send(await createClient(db, body));
  });

  app.get("/api/v1/clients/:clientId", async (req) => {
    const { clientId } = z.object({ clientId: z.uuid() }).parse(req.params);
    return getClient(db, clientId);
  });

  app.get("/api/v1/clients/:clientId/projects", async (req) => {
    const { clientId } = z.object({ clientId: z.uuid() }).parse(req.params);
    await getClient(db, clientId);
    return { projects: await listProjects(db, clientId) };
  });

  app.post("/api/v1/clients/:clientId/projects", async (req, reply) => {
    const { clientId } = z.object({ clientId: z.uuid() }).parse(req.params);
    const body = z
      .object({
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(2000).optional(),
      })
      .parse(req.body);
    return reply.code(201).send(await createProject(db, { clientId, ...body }));
  });

  app.get("/api/v1/projects/:projectId", async (req) => {
    const { projectId } = z.object({ projectId: z.uuid() }).parse(req.params);
    return getProject(db, projectId);
  });

  app.get("/api/v1/projects/:projectId/assets", async (req) => {
    const { projectId } = z.object({ projectId: z.uuid() }).parse(req.params);
    await getProject(db, projectId);
    return { assets: (await listAssets(db, projectId)).map(serializeAsset) };
  });
}

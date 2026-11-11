import { count, desc, eq } from "drizzle-orm";
import type { Database } from "../client.ts";
import { NotFoundError } from "../errors.ts";
import { type Project, assets, clients, projects } from "../schema.ts";
import { getClient } from "./clients.ts";

export async function createProject(
  db: Database,
  input: { clientId: string; name: string; description?: string | null | undefined },
): Promise<Project> {
  await getClient(db, input.clientId); // 404 if the client does not exist
  const [row] = await db
    .insert(projects)
    .values({
      clientId: input.clientId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
    })
    .returning();
  return row!;
}

export type ProjectWithClient = Project & { clientName: string };

export async function getProject(db: Database, id: string): Promise<ProjectWithClient> {
  const [row] = await db
    .select({ project: projects, clientName: clients.name })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(eq(projects.id, id));
  if (!row) throw new NotFoundError("Project", id);
  return { ...row.project, clientName: row.clientName };
}

export async function listProjects(
  db: Database,
  clientId: string,
): Promise<(Project & { assetCount: number })[]> {
  const rows = await db
    .select({ project: projects, assetCount: count(assets.id) })
    .from(projects)
    .leftJoin(assets, eq(assets.projectId, projects.id))
    .where(eq(projects.clientId, clientId))
    .groupBy(projects.id)
    .orderBy(desc(projects.createdAt));
  return rows.map((r) => ({ ...r.project, assetCount: r.assetCount }));
}

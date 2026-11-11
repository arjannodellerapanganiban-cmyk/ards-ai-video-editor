import { asc, count, eq } from "drizzle-orm";
import type { Database } from "../client.ts";
import { ConflictError, NotFoundError, isUniqueViolation } from "../errors.ts";
import { type Client, clients, projects } from "../schema.ts";

export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "client"
  );
}

export async function createClient(db: Database, input: { name: string }): Promise<Client> {
  const name = input.name.trim();
  try {
    const [row] = await db
      .insert(clients)
      .values({ name, slug: slugify(name) })
      .returning();
    return row!;
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError(`A client named "${name}" already exists`);
    throw err;
  }
}

export async function getClient(db: Database, id: string): Promise<Client> {
  const row = await db.query.clients.findFirst({ where: eq(clients.id, id) });
  if (!row) throw new NotFoundError("Client", id);
  return row;
}

export async function listClients(db: Database): Promise<(Client & { projectCount: number })[]> {
  const rows = await db
    .select({ client: clients, projectCount: count(projects.id) })
    .from(clients)
    .leftJoin(projects, eq(projects.clientId, clients.id))
    .groupBy(clients.id)
    .orderBy(asc(clients.name));
  return rows.map((r) => ({ ...r.client, projectCount: r.projectCount }));
}

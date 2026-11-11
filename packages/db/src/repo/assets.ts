import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { NotFoundError } from "../errors.ts";
import { type Asset, type NewAsset, assets } from "../schema.ts";
import { getProject } from "./projects.ts";

export interface CreateAssetInput {
  /** Optional pre-generated id, so storage keys can be computed before insert. */
  id?: string;
  projectId: string;
  originalFilename: string;
  originalKey: string;
  sizeBytes: number;
  contentType?: string | null;
}

/** Creates an asset; the client id is always taken from the project, never from input. */
export async function createAsset(db: Database, input: CreateAssetInput): Promise<Asset> {
  const project = await getProject(db, input.projectId);
  const [row] = await db
    .insert(assets)
    .values({
      id: input.id ?? randomUUID(),
      clientId: project.clientId,
      projectId: project.id,
      originalFilename: input.originalFilename,
      originalKey: input.originalKey,
      sizeBytes: input.sizeBytes,
      contentType: input.contentType ?? null,
      status: "queued",
    })
    .returning();
  return row!;
}

export async function getAsset(db: Database, id: string): Promise<Asset> {
  const row = await db.query.assets.findFirst({ where: eq(assets.id, id) });
  if (!row) throw new NotFoundError("Asset", id);
  return row;
}

export async function listAssets(db: Database, projectId: string): Promise<Asset[]> {
  return db.query.assets.findMany({
    where: eq(assets.projectId, projectId),
    orderBy: desc(assets.createdAt),
  });
}

type AssetPatch = Partial<Omit<NewAsset, "id" | "clientId" | "projectId" | "originalKey">>;

export async function updateAsset(db: Database, id: string, patch: AssetPatch): Promise<Asset> {
  const [row] = await db.update(assets).set(patch).where(eq(assets.id, id)).returning();
  if (!row) throw new NotFoundError("Asset", id);
  return row;
}

export async function markAssetProcessing(db: Database, id: string): Promise<Asset> {
  const [row] = await db
    .update(assets)
    .set({
      status: "processing",
      progress: 0,
      errorMessage: null,
      attempts: sql`${assets.attempts} + 1`,
      processingStartedAt: new Date(),
    })
    .where(eq(assets.id, id))
    .returning();
  if (!row) throw new NotFoundError("Asset", id);
  return row;
}

export async function setAssetProgress(db: Database, id: string, progress: number): Promise<void> {
  const value = Math.max(0, Math.min(100, Math.round(progress)));
  await db
    .update(assets)
    .set({ progress: value })
    .where(and(eq(assets.id, id), eq(assets.status, "processing")));
}

export async function markAssetFailed(db: Database, id: string, message: string): Promise<Asset> {
  return updateAsset(db, id, { status: "failed", errorMessage: message.slice(0, 2000) });
}

export async function deleteAssetRow(db: Database, id: string): Promise<void> {
  await db.delete(assets).where(eq(assets.id, id));
}

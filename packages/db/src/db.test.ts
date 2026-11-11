import { afterAll, beforeAll, expect, it } from "vitest";
import { createDb, type DbHandle } from "./client.ts";
import { ConflictError, NotFoundError } from "./errors.ts";
import {
  createAsset,
  getAsset,
  listAssets,
  markAssetFailed,
  markAssetProcessing,
  setAssetProgress,
} from "./repo/assets.ts";
import { createClient, listClients, slugify } from "./repo/clients.ts";
import { createProject, getProject, listProjects } from "./repo/projects.ts";
import { TEST_DATABASE_URL, describeDb, uniqueName } from "./testing.ts";

it("slugify produces URL-safe slugs", () => {
  expect(slugify("  Café Zürich & Co.  ")).toBe("cafe-zurich-co");
  expect(slugify("!!!")).toBe("client");
});

describeDb("database (integration)", () => {
  let h: DbHandle;
  beforeAll(() => {
    h = createDb(TEST_DATABASE_URL!);
  });
  afterAll(async () => {
    await h.close();
  });

  it("creates clients with unique slugs", async () => {
    const name = uniqueName("Acme");
    const c = await createClient(h.db, { name });
    expect(c.slug).toBe(slugify(name));
    await expect(createClient(h.db, { name })).rejects.toBeInstanceOf(ConflictError);
    const all = await listClients(h.db);
    expect(all.find((x) => x.id === c.id)?.projectCount).toBe(0);
  });

  it("keeps projects and assets separated per client", async () => {
    const a = await createClient(h.db, { name: uniqueName("Client A") });
    const b = await createClient(h.db, { name: uniqueName("Client B") });
    const pa = await createProject(h.db, { clientId: a.id, name: "Launch video" });
    await createProject(h.db, { clientId: b.id, name: "Other" });

    expect((await listProjects(h.db, a.id)).map((p) => p.id)).toEqual([pa.id]);
    expect((await getProject(h.db, pa.id)).clientName).toBe(a.name);

    const asset = await createAsset(h.db, {
      projectId: pa.id,
      originalFilename: "IMG_0001.MOV",
      originalKey: "k",
      sizeBytes: 5_000_000_000, // > 2^32: bigint column
    });
    expect(asset.clientId).toBe(a.id); // derived from the project, never trusted from input
    expect(asset.status).toBe("queued");
    expect(asset.sizeBytes).toBe(5_000_000_000);
    expect((await listAssets(h.db, pa.id)).map((x) => x.id)).toEqual([asset.id]);
    expect((await listProjects(h.db, a.id))[0]?.assetCount).toBe(1);
  });

  it("tracks ingest state transitions", async () => {
    const c = await createClient(h.db, { name: uniqueName("States") });
    const p = await createProject(h.db, { clientId: c.id, name: "P" });
    const asset = await createAsset(h.db, {
      projectId: p.id,
      originalFilename: "a.mp4",
      originalKey: "k2",
      sizeBytes: 10,
    });
    const processing = await markAssetProcessing(h.db, asset.id);
    expect(processing.status).toBe("processing");
    expect(processing.attempts).toBe(1);
    await setAssetProgress(h.db, asset.id, 142);
    expect((await getAsset(h.db, asset.id)).progress).toBe(100);
    const failed = await markAssetFailed(h.db, asset.id, "boom");
    expect(failed.status).toBe("failed");
    expect(failed.errorMessage).toBe("boom");
  });

  it("rejects unknown ids", async () => {
    const missing = "00000000-0000-4000-8000-000000000000";
    await expect(getAsset(h.db, missing)).rejects.toBeInstanceOf(NotFoundError);
    await expect(createProject(h.db, { clientId: missing, name: "x" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

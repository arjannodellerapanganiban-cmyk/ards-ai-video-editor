import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getAsset, updateAsset } from "@ards/db";
import { TEST_DATABASE_URL, describeDb, uniqueName } from "@ards/db/testing";
import { sha256File } from "@ards/media";
import { generateFixtures, type FixtureName } from "@ards/media/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_TOKEN, TusTestClient, startTestApp, type TestApp } from "./testing.ts";

describeDb("API (integration)", () => {
  let t: TestApp;
  let fixtures: Record<FixtureName, string>;
  let fixtureDir: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- loose JSON in tests
  type Json = any;
  const api = (p: string, init: RequestInit = {}) =>
    fetch(`${t.baseUrl}${p}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${TEST_TOKEN}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
  const json = async (res: Response | Promise<Response>): Promise<Json> => (await res).json();

  beforeAll(async () => {
    t = await startTestApp(TEST_DATABASE_URL!, { MAX_UPLOAD_BYTES: String(50 * 1024 * 1024) });
    fixtureDir = await fs.mkdtemp(path.join(os.tmpdir(), "ards-api-fixtures-"));
    fixtures = await generateFixtures(fixtureDir, {
      only: ["camera-landscape-1080p.mp4", "not-a-video.mp4", "mp4-renamed.mkv"],
    });
  });
  afterAll(async () => {
    await t.close();
    await fs.rm(fixtureDir, { recursive: true, force: true });
  });

  async function newProject() {
    const client = await json(
      api("/api/v1/clients", {
        method: "POST",
        body: JSON.stringify({ name: uniqueName("Client") }),
      }),
    );
    const project = await json(
      api(`/api/v1/clients/${client.id}/projects`, {
        method: "POST",
        body: JSON.stringify({ name: "Spring campaign" }),
      }),
    );
    return { client, project };
  }

  describe("authentication", () => {
    it("requires sign-in for API routes but not for health", async () => {
      expect((await fetch(`${t.baseUrl}/health`)).status).toBe(200);
      expect((await fetch(`${t.baseUrl}/api/v1/clients`)).status).toBe(401);
      expect((await fetch(`${t.baseUrl}/api/v1/uploads`, { method: "POST" })).status).toBe(401);
      expect(
        (await fetch(`${t.baseUrl}/api/v1/clients`, { headers: { Authorization: "Bearer wrong" } }))
          .status,
      ).toBe(401);
    });

    it("signs in with the token and uses an HttpOnly session cookie", async () => {
      const bad = await fetch(`${t.baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: "nope" }),
      });
      expect(bad.status).toBe(401);

      const res = await fetch(`${t.baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: TEST_TOKEN }),
      });
      expect(res.status).toBe(200);
      const setCookie = res.headers.get("set-cookie")!;
      expect(setCookie).toMatch(/ards_session=/);
      expect(setCookie).toMatch(/HttpOnly/i);
      expect(setCookie).toMatch(/SameSite=Lax/i);
      expect(setCookie).not.toContain(TEST_TOKEN);
      expect(await res.text()).not.toContain(TEST_TOKEN);

      const cookie = setCookie.split(";")[0]!;
      expect((await fetch(`${t.baseUrl}/api/v1/clients`, { headers: { cookie } })).status).toBe(
        200,
      );
      const session = await json(
        fetch(`${t.baseUrl}/api/v1/auth/session`, { headers: { cookie } }),
      );
      expect(session).toEqual({ authenticated: true });
    });

    it("rate-limits sign-in attempts", async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 12; i++) {
        const r = await fetch(`${t.baseUrl}/api/v1/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: "wrong" }),
        });
        statuses.push(r.status);
      }
      expect(statuses).toContain(429);
    });
  });

  describe("clients and projects", () => {
    it("creates clients and keeps their projects separate", async () => {
      const a = await newProject();
      const b = await newProject();
      const listA = await json(api(`/api/v1/clients/${a.client.id}/projects`));
      expect(listA.projects.map((p: { id: string }) => p.id)).toEqual([a.project.id]);
      expect(listA.projects[0].id).not.toBe(b.project.id);
      const project = await json(api(`/api/v1/projects/${a.project.id}`));
      expect(project.clientName).toBe(a.client.name);
    });

    it("validates input and reports conflicts and unknown ids", async () => {
      expect(
        (await api("/api/v1/clients", { method: "POST", body: JSON.stringify({ name: "" }) }))
          .status,
      ).toBe(400);
      const name = uniqueName("Dup");
      await api("/api/v1/clients", { method: "POST", body: JSON.stringify({ name }) });
      expect(
        (await api("/api/v1/clients", { method: "POST", body: JSON.stringify({ name }) })).status,
      ).toBe(409);
      expect((await api("/api/v1/projects/not-a-uuid")).status).toBe(404);
      expect((await api("/api/v1/projects/00000000-0000-4000-8000-000000000000")).status).toBe(404);
    });
  });

  describe("resumable uploads", () => {
    const tus = () => new TusTestClient(t.baseUrl);

    it("uploads in chunks, stores the original untouched and queues ingest", async () => {
      const { project } = await newProject();
      const file = fixtures["camera-landscape-1080p.mp4"];
      const data = await fs.readFile(file);
      const client = tus();

      // Upload the first part, check the server-side offset (resume), then finish.
      const create = await client.create(data.length, {
        filename: "Client Shoot 01.mp4",
        projectId: project.id,
        filetype: "video/mp4",
      });
      expect(create.status).toBe(201);
      const location = create.headers.get("location")!;
      expect(location.startsWith("/api/v1/uploads/")).toBe(true);
      const half = Math.floor(data.length / 2);
      expect((await client.patch(location, 0, data.subarray(0, half))).status).toBe(204);
      expect(await client.offset(location)).toBe(half);
      const final = await client.patch(location, half, data.subarray(half));
      expect(final.status).toBe(204);
      const assetId = final.headers.get("ards-asset-id")!;
      expect(assetId).toMatch(/^[0-9a-f-]{36}$/);

      const asset = await getAsset(t.db.db, assetId);
      expect(asset).toMatchObject({
        status: "queued",
        originalFilename: "Client Shoot 01.mp4",
        sizeBytes: data.length,
      });
      expect(asset.originalKey).toMatch(
        new RegExp(
          `^clients/${asset.clientId}/projects/${project.id}/assets/${assetId}/original\\.mp4$`,
        ),
      );
      expect(await sha256File(t.storage.resolve(asset.originalKey))).toBe(await sha256File(file));
      expect(t.enqueued).toContain(assetId);
      // Temporary upload files are cleaned up
      expect(await fs.readdir(t.uploadTmpDir)).toEqual([]);

      const listed = await json(api(`/api/v1/projects/${project.id}/assets`));
      expect(listed.assets[0]).toMatchObject({ id: assetId, status: "queued" });
      expect(JSON.stringify(listed)).not.toContain("original_key");
    });

    it("supports several uploads at the same time", async () => {
      const { project } = await newProject();
      const data = await fs.readFile(fixtures["camera-landscape-1080p.mp4"]);
      const results = await Promise.all(
        [1, 2, 3].map((i) =>
          tus().upload(data, { filename: `take-${i}.mp4`, projectId: project.id }, 256 * 1024),
        ),
      );
      expect(results.map((r) => r.final?.status)).toEqual([204, 204, 204]);
      const listed = await json(api(`/api/v1/projects/${project.id}/assets`));
      expect(listed.assets).toHaveLength(3);
    });

    it("rejects unsupported types, oversize files and unknown projects before uploading", async () => {
      const { project } = await newProject();
      expect((await tus().create(10, { filename: "clip.avi", projectId: project.id })).status).toBe(
        415,
      );
      expect(
        (await tus().create(60 * 1024 * 1024, { filename: "big.mp4", projectId: project.id }))
          .status,
      ).toBe(413);
      expect(
        (
          await tus().create(10, {
            filename: "a.mp4",
            projectId: "00000000-0000-4000-8000-000000000000",
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await new TusTestClient(t.baseUrl, {}).create(10, {
            filename: "a.mp4",
            projectId: project.id,
          })
        ).status,
      ).toBe(401);
    });

    it("rejects files whose contents are not a valid video, keeping nothing", async () => {
      const { project } = await newProject();
      for (const [name, message] of [
        ["not-a-video.mp4", /could not be read as a video/],
        ["mp4-renamed.mkv", /do not match its \.mkv extension/],
      ] as const) {
        const { final } = await tus().upload(await fs.readFile(fixtures[name]), {
          filename: name,
          projectId: project.id,
        });
        expect(final?.status).toBe(422);
        expect(await final!.text()).toMatch(message);
      }
      const listed = await json(api(`/api/v1/projects/${project.id}/assets`));
      expect(listed.assets).toEqual([]);
      expect(await fs.readdir(t.uploadTmpDir)).toEqual([]);
    });
  });

  describe("asset files, retry and delete", () => {
    async function uploadedAsset() {
      const { project } = await newProject();
      const data = await fs.readFile(fixtures["camera-landscape-1080p.mp4"]);
      const { final } = await new TusTestClient(t.baseUrl).upload(data, {
        filename: "Ünïcode clip.mp4",
        projectId: project.id,
      });
      return { id: final!.headers.get("ards-asset-id")!, size: data.length };
    }

    it("streams files with HTTP range support and a safe download name", async () => {
      const { id, size } = await uploadedAsset();
      const full = await api(`/api/v1/assets/${id}/files/original`);
      expect(full.status).toBe(200);
      expect(full.headers.get("content-length")).toBe(String(size));
      expect(full.headers.get("content-disposition")).toContain(
        "filename*=UTF-8''%C3%9Cn%C3%AFcode%20clip.mp4",
      );
      const part = await api(`/api/v1/assets/${id}/files/original`, {
        headers: { Range: "bytes=0-99" },
      });
      expect(part.status).toBe(206);
      expect(part.headers.get("content-range")).toBe(`bytes 0-99/${size}`);
      expect((await part.arrayBuffer()).byteLength).toBe(100);
      expect(
        (await api(`/api/v1/assets/${id}/files/original`, { headers: { Range: `bytes=${size}-` } }))
          .status,
      ).toBe(416);
      expect((await api(`/api/v1/assets/${id}/files/proxy`)).status).toBe(404); // not processed yet
      expect((await api(`/api/v1/assets/${id}/files/secret`)).status).toBe(400);
    });

    it("retries failed assets and refuses to retry ready ones", async () => {
      const { id } = await uploadedAsset();
      await updateAsset(t.db.db, id, { status: "failed", errorMessage: "boom" });
      const res = await api(`/api/v1/assets/${id}/retry`, { method: "POST" });
      expect(res.status).toBe(202);
      expect((await json(res)).status).toBe("queued");
      await updateAsset(t.db.db, id, { status: "ready" });
      expect((await api(`/api/v1/assets/${id}/retry`, { method: "POST" })).status).toBe(409);
    });

    it("deletes an asset and all of its files", async () => {
      const { id } = await uploadedAsset();
      const asset = await getAsset(t.db.db, id);
      const dir = path.dirname(t.storage.resolve(asset.originalKey));
      expect((await api(`/api/v1/assets/${id}`, { method: "DELETE" })).status).toBe(204);
      await expect(fs.access(dir)).rejects.toThrow();
      expect((await api(`/api/v1/assets/${id}`)).status).toBe(404);
    });
  });
});

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { generateFixtures } from "@ards/media/testing";
import { expect, test } from "@playwright/test";

const token = process.env.ADMIN_TOKEN;
const unique = (s: string) => `${s} ${Date.now().toString(36)}`;

test.beforeAll(() => {
  if (!token) throw new Error("ADMIN_TOKEN must be set for end-to-end tests");
});

test("signed-out visitors are sent to the login page", async ({ page }) => {
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/login\?next=%2Fclients/);
  await page.fill("#token", "wrong-token");
  await page.click("button[type=submit]");
  await expect(page.locator(".login-card .error-text")).toHaveText("Incorrect access token.");
});

test("upload iPhone and Android footage, process it and play the preview", async ({
  page,
  context,
}) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ards-e2e-"));
  const files = await generateFixtures(dir, {
    only: ["iphone-portrait-hevc-hdr.mov", "android-portrait-vfr.mp4", "not-a-video.mp4"],
  });

  await page.goto("/login");
  await page.fill("#token", token!);
  await page.click("button[type=submit]");
  await expect(page).toHaveURL(/\/clients$/);
  const cookie = (await context.cookies()).find((c) => c.name === "ards_session");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.value).not.toContain(token!);

  const client = unique("E2E Client");
  await page.getByLabel("Add client").fill(client);
  await page.getByRole("button", { name: "Add client" }).click();
  await page.getByText(client, { exact: true }).click();
  await page.getByLabel("New project").fill("E2E Project");
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByText("E2E Project").click();
  await expect(page).toHaveURL(/\/projects\//);

  await page.getByTestId("file-input").setInputFiles(Object.values(files));

  const rejected = page.getByTestId("upload-item").filter({ hasText: "not-a-video.mp4" });
  await expect(rejected).toHaveAttribute("data-state", "error");
  await expect(rejected).toContainText("could not be read as a video");
  await expect(rejected.getByRole("button", { name: "Retry" })).toHaveCount(0);

  const cards = page.getByTestId("asset-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.and(page.locator("[data-status=ready]"))).toHaveCount(2, { timeout: 90_000 });
  await expect(cards.filter({ hasText: "iphone-portrait-hevc-hdr.mov" })).toContainText(
    "1080×1920 · portrait · HEVC HDR",
  );
  await expect(cards.filter({ hasText: "android-portrait-vfr.mp4" })).toContainText("Pixel 8");

  await page.getByRole("link", { name: "iphone-portrait-hevc-hdr.mov", exact: true }).click();
  const video = page.getByTestId("preview-video");
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 30_000 })
    .toBeGreaterThanOrEqual(2);
  expect(await video.evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight])).toEqual([
    720, 1280,
  ]);
  await expect(page.getByTestId("waveform")).toBeVisible();
  await expect(page.getByText("Apple iPhone 15 Pro")).toBeVisible();

  await fs.rm(dir, { recursive: true, force: true });
});

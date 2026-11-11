import { runMigrations } from "./migrate.ts";

/** Vitest global setup: migrate the test database once per test run. */
export default async function setup(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL;
  if (url) await runMigrations(url);
}

import { describe } from "vitest";

/**
 * Integration tests run against a real Postgres given by TEST_DATABASE_URL.
 * Locally they are skipped when it is unset; CI sets REQUIRE_INTEGRATION=1
 * so a missing database fails loudly instead of silently skipping.
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

if (!TEST_DATABASE_URL && process.env.REQUIRE_INTEGRATION === "1") {
  throw new Error("REQUIRE_INTEGRATION=1 but TEST_DATABASE_URL is not set");
}

export const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

export function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

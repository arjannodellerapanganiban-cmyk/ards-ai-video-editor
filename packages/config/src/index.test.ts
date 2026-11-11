import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig, redactConfig } from "./index.ts";

describe("loadConfig", () => {
  it("applies safe defaults with an empty environment", () => {
    const cfg = loadConfig({});
    expect(cfg.API_PORT).toBe(4000);
    expect(cfg.AI_PROVIDER).toBe("none");
    expect(cfg.STORAGE_DRIVER).toBe("local");
  });

  it("does not require an AI key when AI is disabled", () => {
    expect(() => loadConfig({ AI_PROVIDER: "none", ANTHROPIC_API_KEY: "" })).not.toThrow();
  });

  it("requires a key when the anthropic provider is selected", () => {
    expect(() => loadConfig({ AI_PROVIDER: "anthropic" })).toThrow(ConfigError);
  });

  it("requires S3 credentials for the s3 storage driver", () => {
    expect(() => loadConfig({ STORAGE_DRIVER: "s3" })).toThrow(/S3_ACCESS_KEY/);
  });

  it("rejects an invalid port", () => {
    expect(() => loadConfig({ API_PORT: "99999" })).toThrow(ConfigError);
  });
});

describe("redactConfig", () => {
  it("masks secrets and URL credentials", () => {
    const cfg = loadConfig({
      AI_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "sk-test-value",
      DATABASE_URL: "postgres://user:pw@db:5432/x",
    });
    const safe = redactConfig(cfg);
    expect(safe.ANTHROPIC_API_KEY).toBe("***");
    expect(safe.DATABASE_URL).toBe("postgres://***@db:5432/x");
    expect(JSON.stringify(safe)).not.toContain("sk-test-value");
    expect(JSON.stringify(safe)).not.toContain(":pw@");
  });
});

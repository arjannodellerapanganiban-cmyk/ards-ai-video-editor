import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Central, validated runtime configuration shared by the API and worker.
 * Secrets are read from the environment only; they are never logged
 * (see `redactConfig`) and never committed (see `.env.example`).
 */
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optionalString = z.preprocess(emptyToUndefined, z.string().min(1).optional());

export const configSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),

    DATABASE_URL: z
      .string()
      .default("postgres://ards:change-me-local-only@localhost:5432/ards_video"),
    REDIS_URL: z.string().default("redis://localhost:6379"),

    /** Shared access token for the dev environment. Never sent to the browser. */
    ADMIN_TOKEN: optionalString,

    /** Upload/ingest limits (defaults: 4 GiB, 30 minutes). */
    MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(4 * 1024 ** 3),
    MAX_DURATION_SEC: z.coerce
      .number()
      .positive()
      .default(30 * 60),
    ALLOWED_VIDEO_CODECS: z
      .string()
      .default("h264,hevc,vp8,vp9,av1")
      .transform((v) =>
        v
          .split(",")
          .map((c) => c.trim().toLowerCase())
          .filter(Boolean),
      ),
    INGEST_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(1),
    /** Where in-progress resumable uploads are kept (same disk as local storage). */
    UPLOAD_TMP_DIR: z.string().default("./storage/.uploads"),

    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    STORAGE_LOCAL_DIR: z.string().default("./storage"),
    S3_ENDPOINT: optionalString,
    S3_REGION: z.string().default("us-east-1"),
    S3_BUCKET: z.string().default("ards-media"),
    S3_ACCESS_KEY: optionalString,
    S3_SECRET_KEY: optionalString,

    FFMPEG_PATH: z.string().default("ffmpeg"),
    FFPROBE_PATH: z.string().default("ffprobe"),

    TRANSCRIBE_URL: z.string().default("http://localhost:8000"),

    AI_PROVIDER: z.enum(["none", "anthropic"]).default("none"),
    ANTHROPIC_API_KEY: optionalString,
    ANTHROPIC_MODEL: optionalString,
  })
  .superRefine((cfg, ctx) => {
    if (cfg.AI_PROVIDER === "anthropic" && !cfg.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message: "ANTHROPIC_API_KEY is required when AI_PROVIDER=anthropic",
      });
    }
    if (cfg.ADMIN_TOKEN !== undefined && cfg.ADMIN_TOKEN.length < 32) {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_TOKEN"],
        message: "ADMIN_TOKEN must be at least 32 characters (generate: openssl rand -hex 32)",
      });
    }
    if (cfg.STORAGE_DRIVER === "s3" && (!cfg.S3_ACCESS_KEY || !cfg.S3_SECRET_KEY)) {
      ctx.addIssue({
        code: "custom",
        path: ["S3_ACCESS_KEY"],
        message: "S3_ACCESS_KEY and S3_SECRET_KEY are required when STORAGE_DRIVER=s3",
      });
    }
  });

export type AppConfig = z.infer<typeof configSchema>;

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid configuration:\n  - ${issues.join("\n  - ")}`);
    this.name = "ConfigError";
  }
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
    );
  }
  return result.data;
}

const SECRET_KEYS = new Set<keyof AppConfig>([
  "ANTHROPIC_API_KEY",
  "ADMIN_TOKEN",
  "S3_ACCESS_KEY",
  "S3_SECRET_KEY",
]);

/** Returns a copy that is safe to log: secrets masked, credentials stripped from URLs. */
export function redactConfig(config: AppConfig): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config)) {
    if (SECRET_KEYS.has(key as keyof AppConfig)) {
      out[key] = value ? "***" : undefined;
    } else if (typeof value === "string" && /^[a-z]+:\/\/[^/]*@/i.test(value)) {
      out[key] = value.replace(/\/\/[^/]*@/, "//***@");
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** Repository root (directory containing pnpm-workspace.yaml), or cwd if not found. */
export function findWorkspaceRoot(start = process.cwd()): string {
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(start);
    dir = parent;
  }
}

/** Resolves relative paths against the repository root, so apps agree on locations. */
export function resolveFromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(findWorkspaceRoot(), p);
}

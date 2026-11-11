import { defineConfig } from "drizzle-kit";

// Only used by `drizzle-kit generate` to create SQL migrations from src/schema.ts.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./migrations",
  strict: true,
});

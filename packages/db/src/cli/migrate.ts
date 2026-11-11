/* eslint-disable no-console -- CLI script */
import { loadConfig } from "@ards/config";
import { runMigrations } from "../migrate.ts";

const config = loadConfig();
await runMigrations(config.DATABASE_URL);
console.log("Database migrations applied.");

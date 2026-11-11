import { loadConfig, redactConfig } from "@ards/config";
import { buildApp } from "./app.ts";

const config = loadConfig();
const app = await buildApp(config);
app.log.info({ config: redactConfig(config) }, "starting ards-api");

try {
  await app.listen({ port: config.API_PORT, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

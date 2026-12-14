import { createApp } from "./app.js";
import { config } from "./config.js";
import { closeDb, getDb } from "./db/database.js";

const app = createApp();
getDb();

const server = app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      level: "info",
      msg: "supplysphere.api.started",
      port: config.port,
      env: config.nodeEnv,
      docs: `http://localhost:${config.port}/docs`
    })
  );
});

function shutdown(signal: string) {
  console.log(JSON.stringify({ level: "info", msg: "supplysphere.api.shutdown", signal }));
  server.close(() => {
    closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

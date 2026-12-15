import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import { createApp } from "./server/src/app.ts";
import { getEnv } from "./server/src/config/env.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const env = getEnv();
  const app = createApp();

  if (env.nodeEnv !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
      },
      appType: "spa",
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(env.port, "0.0.0.0", () => {
    console.log(
      `GoCreate AI server running on http://0.0.0.0:${env.port} (${env.nodeEnv})`
    );
  });
}

startServer().catch((err) => {
  console.error("Failed to start GoCreate AI server:", err);
  process.exit(1);
});

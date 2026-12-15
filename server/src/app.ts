import express from "express";
import { errorHandler } from "./middleware/errorHandler.ts";
import { createAgentRouter } from "./routes/agentRoutes.ts";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.use(express.json({ limit: "1mb" }));
  app.use("/api", createAgentRouter());
  app.use(errorHandler);

  return app;
}

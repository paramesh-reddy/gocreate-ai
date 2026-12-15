import { Router } from "express";
import multer from "multer";
import {
  getHealth,
  handleAnswerStream,
  handleCancelResponse,
  handleChatStream,
  handleImageDownload,
  handleImageUpload,
} from "../controllers/agentController.ts";
import { agentApiLimiter } from "../middleware/rateLimiter.ts";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error("UNSUPPORTED_IMAGE_TYPE"));
      return;
    }
    cb(null, true);
  },
});

export function createAgentRouter(): Router {
  const router = Router();

  router.get("/health", getHealth);

  router.post("/agent/chat", agentApiLimiter, handleChatStream);
  router.post("/agent/answer", agentApiLimiter, handleAnswerStream);
  router.post("/agent/cancel", agentApiLimiter, handleCancelResponse);
  router.post(
    "/agent/upload",
    agentApiLimiter,
    upload.single("image"),
    handleImageUpload
  );
  router.get("/agent/download", handleImageDownload);

  return router;
}

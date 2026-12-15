import rateLimit from "express-rate-limit";

export const agentApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    error: {
      code: "RATE_LIMITED",
      message: "Too many creative requests. Please wait a minute and try again.",
      retryable: true,
    },
  },
});

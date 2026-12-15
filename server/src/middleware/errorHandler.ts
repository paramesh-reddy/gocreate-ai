import type { NextFunction, Request, Response } from "express";
import multer from "multer";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      res.status(400).json({
        error: {
          code: "FILE_TOO_LARGE",
          message: "Uploaded image must be 10 MB or smaller.",
          retryable: false,
        },
      });
      return;
    }

    res.status(400).json({
      error: {
        code: "UPLOAD_ERROR",
        message: "Could not process the uploaded file.",
        retryable: false,
      },
    });
    return;
  }

  if (err instanceof Error && err.message === "UNSUPPORTED_IMAGE_TYPE") {
    res.status(400).json({
      error: {
        code: "INVALID_FILE_TYPE",
        message: "Please upload a valid PNG, JPEG, or WebP image.",
        retryable: false,
      },
    });
    return;
  }

  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Invalid request payload.",
        retryable: false,
      },
    });
    return;
  }

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred.",
      retryable: true,
    },
  });
}

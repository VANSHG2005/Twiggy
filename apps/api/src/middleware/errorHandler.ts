import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError, type Logger } from "@twiggy/shared";

export function createErrorHandler(logger: Logger) {
  return (
    err: unknown,
    req: Request,
    res: Response,
    _next: NextFunction
  ): void => {
    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error("Operational server error", {
          code: err.code,
          path: req.path,
          method: req.method,
          message: err.message,
        });
      }
      res.status(err.statusCode).json(err.toJSON());
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: err.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
      });
      return;
    }

    const bodyErr = err as { type?: string; status?: number };
    if (bodyErr?.type === "entity.parse.failed") {
      res.status(400).json({
        error: {
          code: "INVALID_JSON",
          message: "Malformed JSON request body",
        },
      });
      return;
    }

    logger.error("Unhandled error", {
      path: req.path,
      method: req.method,
      message: err instanceof Error ? err.message : String(err),
    });

    res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred",
      },
    });
  };
}

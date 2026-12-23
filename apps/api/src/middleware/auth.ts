import type { NextFunction, Request, Response } from "express";
import type { AuthService } from "@twiggy/commerce";
import { AppError, type AuthUser } from "@twiggy/shared";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      bearerToken?: string;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return null;
  }
  return parts[1] || null;
}

export function createAuthMiddleware(authService: AuthService) {
  return async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        throw AppError.unauthorized(
          "Missing or malformed Authorization: Bearer token header",
          "TOKEN_MISSING"
        );
      }
      const user = await authService.verifyToken(token);
      req.user = user;
      req.bearerToken = token;
      next();
    } catch (err) {
      next(err);
    }
  };
}

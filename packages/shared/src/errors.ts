export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Object.setPrototypeOf(this, AppError.prototype);
  }

  toJSON(): Record<string, unknown> {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    };
  }

  static badRequest(code: string, message: string, details?: unknown): AppError {
    return new AppError(400, code, message, details);
  }

  static unauthorized(
    message = "Authentication required",
    code = "UNAUTHORIZED"
  ): AppError {
    return new AppError(401, code, message);
  }

  static forbidden(
    message = "Access denied",
    code = "FORBIDDEN",
    details?: unknown
  ): AppError {
    return new AppError(403, code, message, details);
  }

  static notFound(
    message = "Resource not found",
    code = "NOT_FOUND"
  ): AppError {
    return new AppError(404, code, message);
  }

  static conflict(
    code: string,
    message: string,
    details?: unknown
  ): AppError {
    return new AppError(409, code, message, details);
  }

  static unprocessable(
    code: string,
    message: string,
    details?: unknown
  ): AppError {
    return new AppError(422, code, message, details);
  }
}

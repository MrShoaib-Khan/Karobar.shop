export type FieldErrors = Record<string, string[] | undefined>;

/** An error that the API layer turns into an HTTP response with the given status. */
export class HttpError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly errors?: FieldErrors;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    message: string,
    options: { code?: string; errors?: FieldErrors; headers?: Record<string, string> } = {}
  ) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = options.code;
    this.errors = options.errors;
    this.headers = options.headers;
  }
}

export function isHttpError(error: unknown): error is HttpError {
  return error instanceof HttpError;
}

export const badRequest = (message = "Bad request", errors?: FieldErrors, code?: string) =>
  new HttpError(400, message, { errors, code });
export const unauthorized = (message = "Please log in to continue") =>
  new HttpError(401, message, { code: "UNAUTHORIZED" });
export const forbidden = (message = "You don't have access to this") =>
  new HttpError(403, message, { code: "FORBIDDEN" });
export const notFound = (message = "Not found") => new HttpError(404, message, { code: "NOT_FOUND" });
export const conflict = (message = "Conflict", code?: string) => new HttpError(409, message, { code });
export const tooManyRequests = (message = "Too many requests, please try again later", retryAfterSeconds?: number) =>
  new HttpError(429, message, {
    code: "RATE_LIMITED",
    headers: retryAfterSeconds ? { "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds))) } : undefined,
  });

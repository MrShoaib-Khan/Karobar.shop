/**
 * Client-side API helpers. They unwrap `{ success, data }` and throw `ApiError` on failure.
 *
 *   const { items } = await apiGet<Paginated<Product>>("/api/products", { page: 1, search });
 *   await apiPost("/api/orders", body);
 */
export type FieldErrors = Record<string, string[] | undefined>;

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly errors?: FieldErrors;

  constructor(status: number, message: string, code?: string, errors?: FieldErrors) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }

  /** First error message for a field, e.g. `err.fieldError("phone")`. */
  fieldError(field: string): string | undefined {
    return this.errors?.[field]?.[0];
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export type QueryParams = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

export function withQuery(url: string, params?: QueryParams): string {
  if (!params) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) value.forEach((v) => search.append(key, String(v)));
    else search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${url}${url.includes("?") ? "&" : "?"}${qs}` : url;
}

async function request<T>(method: string, url: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers.set("content-type", "application/json");
  }
  headers.set("accept", "application/json");

  let res: Response;
  try {
    res = await fetch(url, { credentials: "same-origin", ...init, method, headers, body: payload });
  } catch {
    throw new ApiError(0, "No internet connection. Please check your network and try again.", "NETWORK_ERROR");
  }

  let json: { success?: boolean; data?: T; message?: string; code?: string; errors?: FieldErrors } | null = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  if (!res.ok || !json || json.success === false) {
    throw new ApiError(res.status, json?.message ?? "Something went wrong. Please try again.", json?.code, json?.errors);
  }
  return json.data as T;
}

export const apiGet = <T>(url: string, params?: QueryParams, init?: RequestInit) => request<T>("GET", withQuery(url, params), undefined, init);
export const apiPost = <T>(url: string, body?: unknown, init?: RequestInit) => request<T>("POST", url, body ?? {}, init);
export const apiPut = <T>(url: string, body?: unknown, init?: RequestInit) => request<T>("PUT", url, body ?? {}, init);
export const apiPatch = <T>(url: string, body?: unknown, init?: RequestInit) => request<T>("PATCH", url, body ?? {}, init);
export const apiDelete = <T>(url: string, init?: RequestInit) => request<T>("DELETE", url, undefined, init);
/** Multipart upload: `apiUpload("/api/products/1/images", formData)`. */
export const apiUpload = <T>(url: string, formData: FormData, init?: RequestInit) => request<T>("POST", url, formData, init);

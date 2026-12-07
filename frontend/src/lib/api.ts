function resolveBackendBase(raw: string | undefined): string {
  const v = (raw ?? "").trim();
  if (!v) return "/api";
  const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  return `${url.replace(/\/+$/, "")}/api`;
}

// Same-origin "/api" by default. Override at build time (VITE_BACKEND_URL) or at runtime (window.MULEDETECT_API_URL).
export const API_BASE = resolveBackendBase(
  (window as { MULEDETECT_API_URL?: string }).MULEDETECT_API_URL ??
    (import.meta.env.VITE_BACKEND_URL as string | undefined),
);

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown, message?: string) {
    super(message ?? `Request failed with HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export function describeApiError(err: unknown, fallbackAction: string): string {
  if (err instanceof ApiError) {
    const detail = (err.body as { detail?: unknown } | null)?.detail;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (err.status === 404) return `The requested record was not found while trying to ${fallbackAction}. It may have been cleared during a demo reset.`;
    if (err.status === 502 || err.status === 503 || err.status === 504) {
      return `The detection engine is still starting up on the server (HTTP ${err.status}). Wait a few seconds and retry.`;
    }
    if (err.status >= 500) {
      return `The detection server returned an internal error (HTTP ${err.status}) while trying to ${fallbackAction}.`;
    }
    return `Server rejected the request (HTTP ${err.status}) while trying to ${fallbackAction}.`;
  }
  if (err instanceof TypeError) {
    return `Unable to reach the detection engine at ${API_BASE}. Check your connection or wait for the server to wake up.`;
  }
  return `Could not ${fallbackAction}. Retry in a moment.`;
}

let tokenGetter: (() => Promise<string | null>) | null = null;
export function setTokenGetter(fn: (() => Promise<string | null>) | null) {
  tokenGetter = fn;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = tokenGetter ? await tokenGetter().catch(() => null) : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new ApiError(res.status, errBody);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string) => request<T>("GET", path);
export const apiPost = <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? null);
export const apiPatch = <T>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? null);

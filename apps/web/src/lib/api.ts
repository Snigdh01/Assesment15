"use client";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

const ACCESS_KEY = "supplysphere.access";
const REFRESH_KEY = "supplysphere.refresh";
const USER_KEY = "supplysphere.user";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  plant: string | null;
  warehouseId: string | null;
  supplierId: string | null;
  approvalLimitCents: number;
  status: string;
}

export type Role =
  | "admin"
  | "procurement_officer"
  | "supplier"
  | "warehouse_operator"
  | "production_planner"
  | "quality_inspector"
  | "finance_officer";

export interface Envelope<T> {
  data: T;
  meta?: Record<string, unknown> & { total?: number; page?: number; pageSize?: number };
  requestId?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  requestId?: string;
  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACCESS_KEY);
}

export function getStoredUser(): SessionUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionUser;
  } catch {
    return null;
  }
}

export function storeSession(tokens: { accessToken: string; refreshToken: string }, user: SessionUser) {
  window.localStorage.setItem(ACCESS_KEY, tokens.accessToken);
  window.localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event("supplysphere:session"));
}

export function clearSession() {
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new Event("supplysphere:session"));
}

let refreshInFlight: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = window.localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return false;
    try {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken })
      });
      if (!response.ok) return false;
      const payload = (await response.json()) as Envelope<{
        tokens: { accessToken: string; refreshToken: string };
        user: SessionUser;
      }>;
      storeSession(payload.data.tokens, payload.data.user);
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

interface FetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  raw?: BodyInit;
  retry?: boolean;
}

export async function api<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (options.body !== undefined && !options.raw) headers.set("content-type", "application/json");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    body: options.raw ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined)
  });

  if (response.status === 401 && options.retry !== false && (await refreshSession())) {
    return api<T>(path, { ...options, retry: false });
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    const envelope = payload as { error?: { code?: string; message?: string; details?: unknown }; requestId?: string };
    throw new ApiError(
      response.status,
      envelope?.error?.code ?? "HTTP_ERROR",
      envelope?.error?.message ?? `Request failed with status ${response.status}`,
      envelope?.error?.details,
      envelope?.requestId
    );
  }

  return (payload as Envelope<T>).data;
}

export async function apiEnvelope<T>(path: string, options: FetchOptions = {}): Promise<Envelope<T>> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (options.body !== undefined && !options.raw) headers.set("content-type", "application/json");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    body: options.raw ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined)
  });
  const payload = (await response.json()) as Envelope<T>;
  if (!response.ok) {
    const error = payload as unknown as { error?: { code?: string; message?: string; details?: unknown }; requestId?: string };
    throw new ApiError(response.status, error.error?.code ?? "HTTP_ERROR", error.error?.message ?? "Request failed", error.error?.details, error.requestId);
  }
  return payload;
}

export async function login(email: string, password: string) {
  const result = await api<{
    user: SessionUser;
    tokens: { accessToken: string; refreshToken: string };
  }>("/auth/login", { method: "POST", body: { email, password }, retry: false });
  storeSession(result.tokens, result.user);
  return result.user;
}

export function hasRole(user: SessionUser | null, ...roles: Role[]): boolean {
  if (!user) return false;
  return user.role === "admin" || roles.includes(user.role);
}

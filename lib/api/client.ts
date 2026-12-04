import axios, { type AxiosRequestConfig } from "axios";
import { getSession, signOut } from "next-auth/react";

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T;
  error?: {
    code: string;
    details?: unknown;
  };
}

let cachedSession: any = null;
let cachedSessionExpiry = 0;

export async function getCachedSession(forceRefresh = false) {
  if (!forceRefresh && cachedSession && Date.now() < cachedSessionExpiry) {
    const expires = cachedSession?.accessTokenExpires
      ? Number(cachedSession.accessTokenExpires)
      : 0;
    // Only return cached session if the token is not expiring in the next 30s
    if (!expires || Date.now() < expires - 30000) {
      return cachedSession;
    }
  }
  cachedSession = await getSession();
  cachedSessionExpiry = Date.now() + 60000; // cache for 1 minute
  return cachedSession;
}

export async function ensureValidAccessToken(): Promise<string | undefined> {
  let session = await getCachedSession();
  const expires = session?.accessTokenExpires ? Number(session.accessTokenExpires) : 0;
  if (!session?.accessToken || (expires && Date.now() >= expires - 30000)) {
    session = await getCachedSession(true);
  }
  return session?.accessToken;
}

const rawBaseURL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";
const baseURL = rawBaseURL.replace(/\/+$/, "");

export const client = axios.create({
  baseURL,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

let refreshPromise: Promise<void> | undefined;
let redirectingToLogin = false;

async function forceLogin() {
  if (typeof window === "undefined" || redirectingToLogin) return;
  redirectingToLogin = true;
  cachedSessionExpiry = 0;
  try {
    await signOut({ callbackUrl: "/login" });
  } catch {
    window.location.assign("/login");
  }
}

export function refreshSession() {
  refreshPromise ??= fetch("/api/auth/refresh", { method: "POST" })
    .then(async (response) => {
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.message ?? "Session refresh failed");
      }

      return payload;
    })
    .finally(() => {
      refreshPromise = undefined;
    });
  return refreshPromise;
}

client.interceptors.request.use(async (config) => {
  if (config.url) {
    config.url = config.url.replace(/^\/api(?:\/v1)?(?=\/|$)/, "") || "/";
  }

  const session = (await getCachedSession()) as (Awaited<ReturnType<typeof getSession>> & {
    accessToken?: string;
    error?: string;
  }) | null;

  if (session?.error) {
    await forceLogin();
    return Promise.reject(new Error("Session expired"));
  }

  if (session?.accessToken) {
    config.headers.set("Authorization", `Bearer ${session.accessToken}`);
  }

  return config;
});

client.interceptors.response.use(undefined, async (error) => {
  const config = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;

  if (error.response?.status !== 401 || !config || config._retry) {
    return Promise.reject(error);
  }

  config._retry = true;
  try {
    await refreshSession();
    cachedSessionExpiry = 0; // force refresh
  } catch {
    await forceLogin();
    return Promise.reject(error);
  }

  const refreshed = (await getCachedSession(true)) as (Awaited<ReturnType<typeof getSession>> & {
    accessToken?: string;
    error?: string;
  }) | null;
  if (!refreshed?.accessToken || refreshed.error) {
    await forceLogin();
    return Promise.reject(error);
  }

  config.headers = { ...config.headers, Authorization: `Bearer ${refreshed.accessToken}` };
  return client.request(config);
});

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

function handleError(error: unknown): never {
  if (axios.isAxiosError(error)) {
    const errorData = error.response?.data;
    const detailList = errorData?.error?.details || errorData?.detail;
    const detailMessage =
      Array.isArray(detailList) && detailList.length > 0
        ? detailList
            .map((d: any) => d.message || d.msg)
            .filter(Boolean)
            .join("; ")
        : null;
    const message =
      detailMessage ||
      errorData?.message ||
      (typeof errorData?.detail === "string" ? errorData.detail : null) ||
      error.message ||
      "An unexpected API error occurred";
    const code = errorData?.error?.code;
    const details = errorData?.error?.details || errorData?.detail;
    throw new ApiError(message, error.response?.status, code, details);
  }
  throw error;
}

function unwrapResponse<T>(payload: unknown): T {
  if (
    payload &&
    typeof payload === "object" &&
    "success" in payload &&
    "data" in payload
  ) {
    return (payload as ApiResponse<T>).data;
  }
  return payload as T;
}

export const api = {
  async get<T>(path: string, config?: AxiosRequestConfig): Promise<T> {
    try {
      const response = await client.get<unknown>(path, config);
      return unwrapResponse<T>(response.data);
    } catch (error) {
      handleError(error);
    }
  },

  async post<T, B = unknown>(path: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
    try {
      const response = await client.post<unknown>(path, body, config);
      return unwrapResponse<T>(response.data);
    } catch (error) {
      handleError(error);
    }
  },

  async put<T, B = unknown>(path: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
    try {
      const response = await client.put<unknown>(path, body, config);
      return unwrapResponse<T>(response.data);
    } catch (error) {
      handleError(error);
    }
  },

  async patch<T, B = unknown>(path: string, body?: B, config?: AxiosRequestConfig): Promise<T> {
    try {
      const response = await client.patch<unknown>(path, body, config);
      return unwrapResponse<T>(response.data);
    } catch (error) {
      handleError(error);
    }
  },

  async delete<T>(path: string, config?: AxiosRequestConfig): Promise<T> {
    try {
      const response = await client.delete<unknown>(path, config);
      return unwrapResponse<T>(response.data);
    } catch (error) {
      handleError(error);
    }
  },

  async upload<T>(path: string, formData: FormData, config?: AxiosRequestConfig): Promise<T> {
    try {
      const response = await client.post<unknown>(path, formData, {
        ...config,
        headers: {
          ...config?.headers,
          "Content-Type": "multipart/form-data",
        },
      });
      return unwrapResponse<T>(response.data);
    } catch (error) {
      handleError(error);
    }
  },
};

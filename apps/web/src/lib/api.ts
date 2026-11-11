/** Typed client for the ARDS API (same-origin; the session cookie is HttpOnly). */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/api/v1/auth/")) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  }
  if (!res.ok) {
    let message = res.statusText;
    try {
      message = ((await res.json()) as { message?: string }).message ?? message;
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(res.status, message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export interface Client {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  projectCount?: number;
}

export interface Project {
  id: string;
  clientId: string;
  name: string;
  description: string | null;
  createdAt: string;
  assetCount?: number;
  clientName?: string;
}

export type AssetStatus = "queued" | "processing" | "ready" | "failed";

export interface ThumbLayout {
  interval: number;
  count: number;
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
}

export interface Asset {
  id: string;
  clientId: string;
  projectId: string;
  originalFilename: string;
  sizeBytes: number;
  sha256: string | null;
  status: AssetStatus;
  progress: number;
  errorMessage: string | null;
  media: {
    container: string | null;
    durationSec: number;
    width: number;
    height: number;
    fps: number | null;
    rotation: number | null;
    orientation: "landscape" | "portrait" | "square";
    videoCodec: string;
    audioCodec: string | null;
    hasAudio: boolean;
    isHdr: boolean;
    device: { make: string | null; model: string | null } | null;
  } | null;
  thumbs: ThumbLayout | null;
  files: Record<"original" | "proxy" | "poster" | "thumbs" | "audio" | "waveform", string | null>;
  createdAt: string;
  readyAt: string | null;
}

export interface Meta {
  uploads: {
    maxBytes: number;
    maxDurationSec: number;
    acceptedExtensions: string[];
    videoCodecs: string[];
  };
  brand: { name: string; isPlaceholder: boolean };
}

export const api = {
  meta: () => request<Meta>("/api/v1/meta"),
  session: () => request<{ authenticated: boolean }>("/api/v1/auth/session"),
  login: (token: string) =>
    request<{ authenticated: boolean }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  logout: () => request<void>("/api/v1/auth/logout", { method: "POST" }),
  clients: () => request<{ clients: Client[] }>("/api/v1/clients"),
  client: (id: string) => request<Client>(`/api/v1/clients/${id}`),
  createClient: (name: string) =>
    request<Client>("/api/v1/clients", { method: "POST", body: JSON.stringify({ name }) }),
  projects: (clientId: string) =>
    request<{ projects: Project[] }>(`/api/v1/clients/${clientId}/projects`),
  createProject: (clientId: string, name: string, description?: string) =>
    request<Project>(`/api/v1/clients/${clientId}/projects`, {
      method: "POST",
      body: JSON.stringify({ name, ...(description ? { description } : {}) }),
    }),
  project: (id: string) => request<Project>(`/api/v1/projects/${id}`),
  assets: (projectId: string) =>
    request<{ assets: Asset[] }>(`/api/v1/projects/${projectId}/assets`),
  asset: (id: string) => request<Asset>(`/api/v1/assets/${id}`),
  retryAsset: (id: string) => request<Asset>(`/api/v1/assets/${id}/retry`, { method: "POST" }),
  deleteAsset: (id: string) => request<void>(`/api/v1/assets/${id}`, { method: "DELETE" }),
};

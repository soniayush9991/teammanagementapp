// Small wrapper around fetch for talking to our own server.

import type { BackupFile, Entry, EntryInput, Mock, MockInput, Review, Settings, TutorSession } from "../shared/types";

export interface Health {
  ok: boolean;
  aiConfigured: boolean;
  model: string;
  today: string;
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the GMAT Coach server. Is it still running in your terminal?");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  health: () => request<Health>("GET", "/api/health"),
  entries: () => request<Entry[]>("GET", "/api/entries"),
  createEntry: (e: EntryInput) => request<Entry>("POST", "/api/entries", e),
  updateEntry: (id: number, e: EntryInput) => request<Entry>("PUT", `/api/entries/${id}`, e),
  deleteEntry: (id: number) => request<void>("DELETE", `/api/entries/${id}`),
  mocks: () => request<Mock[]>("GET", "/api/mocks"),
  createMock: (m: MockInput) => request<Mock>("POST", "/api/mocks", m),
  updateMock: (id: number, m: MockInput) => request<Mock>("PUT", `/api/mocks/${id}`, m),
  deleteMock: (id: number) => request<void>("DELETE", `/api/mocks/${id}`),
  settings: () => request<Settings>("GET", "/api/settings"),
  saveSettings: (s: Settings) => request<Settings>("PUT", "/api/settings", s),
  reviews: () => request<Review[]>("GET", "/api/reviews"),
  reviewPreview: () => request<unknown>("GET", "/api/reviews/preview"),
  runReview: () => request<Review>("POST", "/api/reviews"),
  tutorSessions: () => request<TutorSession[]>("GET", "/api/tutor"),
  tutorPreview: (entryId: number, reasoning: string) =>
    request<{ system: string; user: string }>("GET", `/api/tutor/preview?entryId=${entryId}&reasoning=${encodeURIComponent(reasoning)}`),
  runTutor: (entryId: number, reasoning: string, previousId: number | null) =>
    request<TutorSession>("POST", "/api/tutor", { entryId, reasoning, previousId }),
  importBackup: (b: BackupFile) =>
    request<{ ok: true; entries: number; mocks: number; reviews: number; safetyCopy: string | null }>("POST", "/api/import", b),
};

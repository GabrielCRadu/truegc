import type {
  Campaign,
  CreateSubmissionResponse,
  FeedItem,
  Profile,
  Quest,
  Submission,
  Terms,
  User,
} from "./types";

// Phone needs the PC LAN IP, e.g. http://192.168.1.20:8787
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:8787").replace(/\/+$/, "");

/** The API may hand out localhost urls (local file store); point them at the API host. */
export function fixUrl(url: string): string {
  return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/, API_URL);
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Playback address of an attendee's own clip. */
export const clipUrl = (submissionId: string) => `${API_URL}/submissions/${submissionId}/video`;

// Festival networks are bad: never wait forever.
const TIMEOUT_MS = 25_000; // the API itself retries flaky database calls

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let res: Response;
  let text: string;
  try {
    res = await fetch(API_URL + path, {
      ...init,
      signal: abort.signal,
      headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    });
    text = await res.text();
  } finally {
    clearTimeout(timer);
  }
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  sendCode: (email: string) => request<null>("/auth/code", { method: "POST", body: JSON.stringify({ email }) }),
  verifyCode: (input: { email: string; code: string; name: string; termsVersion: string }) =>
    request<User>("/auth/verify", { method: "POST", body: JSON.stringify(input) }),
  consent: (userId: string, termsVersion: string) =>
    request<null>("/auth/consent", { method: "POST", body: JSON.stringify({ userId, termsVersion }) }),
  campaigns: () => request<Campaign[]>("/campaigns?stage=FILMING&published=1"),
  quest: (id: string) => request<Quest>(`/quests/${id}`),
  terms: (lang: string) => request<Terms>(`/terms?lang=${lang}`),
  feed: () => request<FeedItem[]>("/feed"),
  profile: (userId: string) => request<Profile>(`/users/${userId}/profile`),
  submission: (id: string) => request<Submission>(`/submissions/${id}`),
  createSubmission: (questId: string, attendeeId: string) =>
    request<CreateSubmissionResponse>("/submissions", {
      method: "POST",
      body: JSON.stringify({ questId, attendeeId, contentType: "video/mp4" }),
    }),
  done: (id: string) => request<Submission>(`/submissions/${id}/done`, { method: "POST" }),
};

// Quests seen in the Quests tab, so the camera can show reminders without a refetch.
const questCache = new Map<string, Quest>();

export function cacheQuests(campaigns: Campaign[]) {
  for (const c of campaigns) for (const q of c.quests) questCache.set(q.id, q);
}

export async function getQuest(id: string): Promise<Quest> {
  const hit = questCache.get(id);
  if (hit) return hit;
  const q = await api.quest(id);
  questCache.set(id, q);
  return q;
}

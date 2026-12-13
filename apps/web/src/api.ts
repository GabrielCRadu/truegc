import type {
  AddBrandAssetBody,
  BrandAssetKind,
  BrandKit,
  Campaign,
  CreateCampaignBody,
  CreateSubmissionResponse,
  Cut,
  Quest,
  QuestFieldsBody,
  Submission,
  SwapPartBody,
  UpdateBrandKitBody,
  UpdateCampaignBody,
  UploadUrlResponse,
  User,
} from "@truegc/contracts";
import { useEffect, useState } from "react";

/** One run of the Editor agent; the new version is `cutId`. */
export interface EditJob {
  id: string;
  status: "RUNNING" | "DONE" | "FAILED";
  steps: string[];
  cutId?: string;
  error?: string;
}

export const API = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `${method} ${path} failed (${res.status})`);
  return data as T;
}

async function put(url: string, file: File, contentType: string) {
  const res = await fetch(url, { method: "PUT", headers: { "content-type": contentType }, body: file });
  if (!res.ok) throw new Error(`upload failed (${res.status})`);
}

export const api = {
  attendees: () => call<User[]>("GET", "/users?role=attendee"),

  campaigns: () => call<Campaign[]>("GET", "/campaigns"),
  campaign: (id: string) => call<Campaign>("GET", `/campaigns/${id}`),
  createCampaign: (body: CreateCampaignBody) => call<Campaign>("POST", "/campaigns", body),
  updateCampaign: (id: string, body: UpdateCampaignBody) => call<Campaign>("PATCH", `/campaigns/${id}`, body),
  publish: (id: string) => call<Campaign>("POST", `/campaigns/${id}/publish`),

  addQuest: (campaignId: string, body: QuestFieldsBody) => call<Quest>("POST", `/campaigns/${campaignId}/quests`, body),
  updateQuest: (id: string, body: Partial<QuestFieldsBody>) => call<Quest>("PATCH", `/quests/${id}`, body),
  deleteQuest: (id: string) => call<null>("DELETE", `/quests/${id}`),

  submissions: (questId: string) => call<Submission[]>("GET", `/quests/${questId}/submissions`),
  videoUrl: (submissionId: string) => `${API}/submissions/${submissionId}/video`,

  cuts: (campaignId: string) => call<Cut[]>("GET", `/campaigns/${campaignId}/cuts`),
  draftCut: (campaignId: string) => call<Cut>("POST", `/campaigns/${campaignId}/cuts`),
  swap: (cutId: string, index: number, body: SwapPartBody) => call<Cut>("PUT", `/cuts/${cutId}/parts/${index}`, body),
  render: (cutId: string) => call<Cut>("POST", `/cuts/${cutId}/render`),
  editCut: (cutId: string, wish: { brief?: string }) => call<EditJob>("POST", `/cuts/${cutId}/edit`, wish),
  /** With a url: the organiser's picture. Without: the agents suggest one. */
  thumbnail: (cutId: string, url?: string) => call<Cut>("POST", `/cuts/${cutId}/thumbnail`, { url }),
  editJob: (jobId: string) => call<EditJob>("GET", `/edits/${jobId}`),
  approve: (cutId: string) => call<Cut>("POST", `/cuts/${cutId}/approve`),
  exportUrl: (cutId: string, kind: "raw" | "resolve") => `${API}/cuts/${cutId}/export/${kind}.zip`,

  brandKit: () => call<BrandKit>("GET", "/brand-kit"),
  saveBrandKit: (body: UpdateBrandKitBody) => call<BrandKit>("PUT", "/brand-kit", body),
  addAsset: (body: AddBrandAssetBody) => call<unknown>("POST", "/brand-kit/assets", body),
  deleteAsset: (id: string) => call<null>("DELETE", `/brand-kit/assets/${id}`),

  /** Upload a cover, logo, font, song, sound or reference video. Returns its public url. */
  async uploadFile(kind: BrandAssetKind, file: File): Promise<string> {
    const contentType = file.type || "application/octet-stream";
    const { uploadUrl, url } = await call<UploadUrlResponse>("POST", "/uploads", {
      kind,
      fileName: file.name,
      contentType,
    });
    await put(uploadUrl, file, contentType);
    return url;
  },

  /** Same flow as the phone: signed url, PUT the bytes, then /done. */
  async uploadClip(questId: string, attendeeId: string, file: File) {
    const contentType = file.type || "video/mp4";
    const { submission, uploadUrl } = await call<CreateSubmissionResponse>("POST", "/submissions", {
      questId,
      attendeeId,
      contentType,
    });
    await put(uploadUrl, file, contentType);
    return call<Submission>("POST", `/submissions/${submission.id}/done`);
  },
};

/** Last good result per key, so a page opened again shows at once and refreshes behind. */
const cache = new Map<string, unknown>();

/** Fill the cache before the page is opened. */
export function prefetch(key: string, load: () => Promise<unknown>) {
  void load().then((data) => cache.set(key, data), () => {});
}

/** Load now and every `ms`. A failed poll keeps the last data and reports the error. */
export function usePoll<T>(load: () => Promise<T>, key: string, ms = 5000) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>(() => ({ key, data: cache.get(key) as T | undefined }));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      try {
        const data = await load();
        cache.set(key, data);
        if (alive) setState({ key, data });
      } catch (err) {
        if (alive) setState((s) => ({ key, data: s.key === key ? s.data : undefined, error: (err as Error).message }));
      }
      if (alive) timer = setTimeout(run, ms);
    };
    void run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [key, ms, tick]);
  const current: { data?: T; error?: string } = state.key === key ? state : { data: cache.get(key) as T | undefined };
  return { data: current.data, error: current.error, refresh: () => setTick((t) => t + 1) };
}

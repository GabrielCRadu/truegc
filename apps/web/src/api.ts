import type {
  Brand,
  CreateQuestBody,
  CreateSubmissionResponse,
  Cut,
  Quest,
  Submission,
  User,
} from "@truegc/contracts";
import { useEffect, useState } from "react";

export const API = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `${method} ${path} failed (${res.status})`);
  return data as T;
}

export const api = {
  attendees: () => call<User[]>("GET", "/users?role=attendee"),
  quests: () => call<Quest[]>("GET", "/quests"),
  createQuest: (body: CreateQuestBody) => call<Quest>("POST", "/quests", body),
  saveBrand: (questId: string, brand: Brand) => call<Quest>("PUT", `/quests/${questId}/brand`, brand),
  submissions: (questId: string) => call<Submission[]>("GET", `/quests/${questId}/submissions`),
  videoUrl: (submissionId: string) => `${API}/submissions/${submissionId}/video`,
  cuts: (questId: string) => call<Cut[]>("GET", `/quests/${questId}/cuts`),
  buildCut: (questId: string) => call<Cut>("POST", `/quests/${questId}/cuts`),
  approveCut: (cutId: string) => call<Cut>("POST", `/cuts/${cutId}/approve`),

  /** Same flow as the phone: signed url, PUT the bytes, then /done. */
  async upload(questId: string, attendeeId: string, file: File) {
    const contentType = file.type || "video/mp4";
    const { submission, uploadUrl } = await call<CreateSubmissionResponse>("POST", "/submissions", {
      questId,
      attendeeId,
      contentType,
    });
    const put = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": contentType }, body: file });
    if (!put.ok) throw new Error(`upload failed (${put.status})`);
    return call<Submission>("POST", `/submissions/${submission.id}/done`);
  },
};

/** Load now and every `ms`. A failed poll keeps the last data and reports the error. */
export function usePoll<T>(load: () => Promise<T>, key: string, ms = 5000) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      try {
        const data = await load();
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
  const current = state.key === key ? state : { key };
  return { data: current.data as T | undefined, error: (current as { error?: string }).error, refresh: () => setTick((t) => t + 1) };
}
